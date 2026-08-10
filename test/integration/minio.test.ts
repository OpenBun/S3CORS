import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { CreateBucketCommand, DeleteBucketCommand } from "@aws-sdk/client-s3";
import { buildS3Client } from "../../src/services/s3Client.js";
import { getCors, putCors } from "../../src/services/corsService.js";
import { runBulk } from "../../src/services/bulkProcessor.js";
import { mapS3Error } from "../../src/utils/errors.js";

// NOTE: MinIO Community Edition (the free `minio/minio` image) returns
// "NotImplemented" for bucket-level CORS write operations (PutBucketCors /
// DeleteBucketCors) -- bucket CORS is an Enterprise/AIStor-only feature.
// GetBucketCors on a bucket with no configuration still works and correctly
// reports NoSuchCORSConfiguration. These tests are written against that
// real, confirmed behavior: they verify connectivity/signing work end-to-end
// and that this service surfaces the provider's capability limitation as a
// clean, normalized error instead of crashing -- exactly the behavior the
// service is designed to provide for partially-compatible providers.
// Run against AWS, Wasabi, DigitalOcean Spaces, or MinIO AIStor/Enterprise
// to exercise full create/read/delete CORS round-trips.

const MINIO_ENDPOINT = process.env.MINIO_ENDPOINT ?? "http://127.0.0.1:9000";
const MINIO_ACCESS_KEY = process.env.MINIO_ACCESS_KEY ?? "minioadmin";
const MINIO_SECRET_KEY = process.env.MINIO_SECRET_KEY ?? "minioadmin";

async function isMinioReachable(): Promise<boolean> {
  try {
    const res = await fetch(`${MINIO_ENDPOINT}/minio/health/live`, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

const minioAvailable = await isMinioReachable();

describe.skipIf(!minioAvailable)("CORS service against a real MinIO instance", () => {
  const client = buildS3Client({
    endpoint: MINIO_ENDPOINT,
    region: "us-east-1",
    accessKeyId: MINIO_ACCESS_KEY,
    secretAccessKey: MINIO_SECRET_KEY,
    forcePathStyle: true,
  });

  const bucket = `cors-manager-test-${Date.now()}`;
  const bulkBuckets = [`${bucket}-bulk-1`, `${bucket}-bulk-2`];

  beforeAll(async () => {
    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    for (const b of bulkBuckets) {
      await client.send(new CreateBucketCommand({ Bucket: b }));
    }
  });

  afterAll(async () => {
    for (const b of [bucket, ...bulkBuckets]) {
      await client.send(new DeleteBucketCommand({ Bucket: b })).catch(() => undefined);
    }
  });

  it("reports no CORS configuration on a fresh bucket (real GetBucketCors round-trip)", async () => {
    const result = await getCors(client, bucket);
    expect(result.configured).toBe(false);
    expect(result.rules).toEqual([]);
  });

  it("surfaces MinIO CE's lack of PutBucketCors support as a clean, non-retryable error", async () => {
    const rules = [{ AllowedMethods: ["GET", "HEAD"], AllowedOrigins: ["https://example.com"] }];

    await expect(putCors(client, bucket, rules)).rejects.toMatchObject({ name: "NotImplemented" });

    // Confirm our own error-normalization layer treats this correctly:
    // it's a permanent capability gap, not a transient failure worth retrying.
    try {
      await putCors(client, bucket, rules);
      expect.unreachable("putCors should have thrown");
    } catch (err) {
      const normalized = mapS3Error(err);
      expect(normalized.code).toBe("NotImplemented");
      expect(normalized.retryable).toBe(false);
    }
  });

  it("bulk processor aggregates per-bucket NotImplemented failures instead of crashing", async () => {
    const rules = [{ AllowedMethods: ["GET"], AllowedOrigins: ["*"] }];

    const result = await runBulk(bulkBuckets, (b) => putCors(client, b, rules));

    expect(result.success).toBe(false);
    expect(result.total).toBe(bulkBuckets.length);
    expect(result.failed).toBe(bulkBuckets.length);
    for (const item of result.results) {
      expect(item.success).toBe(false);
      expect(item.error?.code).toBe("NotImplemented");
    }
  });
});

if (!minioAvailable) {
  describe("CORS service against a real MinIO instance", () => {
    it.skip(`skipped: no MinIO instance reachable at ${MINIO_ENDPOINT}`, () => {});
  });
}
