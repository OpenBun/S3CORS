import { S3Client } from "@aws-sdk/client-s3";
import { config } from "../config/env.js";

export interface S3ClientParams {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}

/**
 * Builds a fresh S3Client for a single request from caller-supplied
 * credentials. The client (and the plaintext credentials it holds) is
 * discarded once the request completes; nothing here is cached or reused
 * across requests.
 */
export function buildS3Client(params: S3ClientParams): S3Client {
  return new S3Client({
    endpoint: params.endpoint,
    region: params.region,
    forcePathStyle: params.forcePathStyle ?? false,
    credentials: {
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
    },
    maxAttempts: config.MAX_RETRIES + 1,
    // Recent AWS SDK v3 versions default to always sending flexible-checksum
    // headers (WHEN_SUPPORTED), which many S3-compatible providers (e.g.
    // MinIO) reject with "NotImplemented: A header you provided implies
    // functionality that is not implemented". Since this service must work
    // across many non-AWS providers, only send/require checksums when the
    // operation actually requires them.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}
