import pLimit from "p-limit";
import { config } from "../config/env.js";
import { AppError, mapS3Error } from "../utils/errors.js";

export interface BulkItemResult {
  bucket: string;
  success: boolean;
  error?: { code: string; message: string };
}

export interface BulkResult {
  success: boolean;
  total: number;
  successful: number;
  failed: number;
  results: BulkItemResult[];
}

/**
 * Runs `worker` for every bucket with bounded concurrency (BULK_CONCURRENCY),
 * collecting a per-bucket success/failure result rather than failing the
 * whole batch on a single error.
 */
export async function runBulk(
  buckets: string[],
  worker: (bucket: string) => Promise<void>,
): Promise<BulkResult> {
  if (buckets.length === 0) {
    throw new AppError(400, "EmptyBucketList", "The buckets array must contain at least one bucket.");
  }
  if (buckets.length > config.MAX_BULK_BUCKETS) {
    throw new AppError(
      400,
      "TooManyBuckets",
      `The buckets array exceeds the maximum of ${config.MAX_BULK_BUCKETS} buckets per request.`,
    );
  }

  const limit = pLimit(config.BULK_CONCURRENCY);

  const results: BulkItemResult[] = await Promise.all(
    buckets.map((bucket) =>
      limit(async (): Promise<BulkItemResult> => {
        try {
          await worker(bucket);
          return { bucket, success: true };
        } catch (err) {
          const normalized = mapS3Error(err);
          return {
            bucket,
            success: false,
            error: { code: normalized.code, message: normalized.message },
          };
        }
      }),
    ),
  );

  const successful = results.filter((r) => r.success).length;
  const failed = results.length - successful;

  return {
    success: failed === 0,
    total: results.length,
    successful,
    failed,
    results,
  };
}
