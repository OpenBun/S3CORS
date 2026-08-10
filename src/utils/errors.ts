/**
 * Normalized application error. Never carries credentials, stack traces,
 * or other sensitive data in its public fields.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface NormalizedError {
  code: string;
  message: string;
  statusCode: number;
  retryable: boolean;
}

// S3 error codes that represent transient failures worth retrying.
const RETRYABLE_CODES = new Set([
  "SlowDown",
  "InternalError",
  "ServiceUnavailable",
  "RequestTimeout",
  "RequestTimeoutException",
  "ThrottlingException",
  "TooManyRequestsException",
]);

// S3 error codes that should never be retried.
const NON_RETRYABLE_CODES = new Set([
  "AccessDenied",
  "InvalidAccessKeyId",
  "SignatureDoesNotMatch",
  "NoSuchBucket",
  "NoSuchCORSConfiguration",
  "InvalidRequest",
  "MalformedXML",
  // Returned by some S3-compatible providers (e.g. MinIO Community Edition)
  // for operations they don't implement at all, such as PutBucketCors.
  // Retrying can never succeed since it's a permanent capability gap.
  "NotImplemented",
]);

function isRetryableStatus(statusCode: number | undefined): boolean {
  if (!statusCode) return false;
  return statusCode === 429 || (statusCode >= 500 && statusCode <= 599);
}

/**
 * Maps any thrown error (typically from the AWS SDK) to a normalized,
 * safe-to-return shape. Never includes stack traces or request internals.
 */
export function mapS3Error(err: unknown): NormalizedError {
  if (err instanceof AppError) {
    return {
      code: err.code,
      message: err.message,
      statusCode: err.statusCode,
      retryable: false,
    };
  }

  if (err && typeof err === "object") {
    const anyErr = err as {
      name?: string;
      Code?: string;
      message?: string;
      $metadata?: { httpStatusCode?: number };
    };
    const code = anyErr.Code ?? anyErr.name ?? "UnknownError";
    const httpStatusCode = anyErr.$metadata?.httpStatusCode;
    const retryable =
      RETRYABLE_CODES.has(code) ||
      (!NON_RETRYABLE_CODES.has(code) && isRetryableStatus(httpStatusCode));

    return {
      code,
      message: anyErr.message ?? "An unexpected error occurred.",
      statusCode: httpStatusCode ?? (retryable ? 502 : 500),
      retryable,
    };
  }

  return {
    code: "UnknownError",
    message: "An unexpected error occurred.",
    statusCode: 500,
    retryable: false,
  };
}

export function isNoSuchCorsConfiguration(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { name?: string; Code?: string };
  return anyErr.name === "NoSuchCORSConfiguration" || anyErr.Code === "NoSuchCORSConfiguration";
}
