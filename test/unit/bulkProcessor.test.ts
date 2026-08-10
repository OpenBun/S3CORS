import { describe, it, expect } from "vitest";
import { runBulk } from "../../src/services/bulkProcessor.js";
import { config } from "../../src/config/env.js";
import { AppError } from "../../src/utils/errors.js";

describe("bulkProcessor", () => {
  it("aggregates per-bucket success and failure results", async () => {
    const buckets = ["ok-1", "fail-1", "ok-2", "fail-2"];
    const result = await runBulk(buckets, async (bucket) => {
      if (bucket.startsWith("fail")) {
        throw { name: "AccessDenied", message: "denied", $metadata: { httpStatusCode: 403 } };
      }
    });

    expect(result.total).toBe(4);
    expect(result.successful).toBe(2);
    expect(result.failed).toBe(2);
    expect(result.success).toBe(false);
    const failedEntry = result.results.find((r) => r.bucket === "fail-1");
    expect(failedEntry?.error?.code).toBe("AccessDenied");
  });

  it("reports overall success when every bucket succeeds", async () => {
    const result = await runBulk(["a", "b", "c"], async () => {
      /* no-op */
    });
    expect(result.success).toBe(true);
    expect(result.failed).toBe(0);
  });

  it("never runs more than BULK_CONCURRENCY workers at once", async () => {
    const buckets = Array.from({ length: config.BULK_CONCURRENCY * 3 }, (_, i) => `bucket-${i}`);
    let active = 0;
    let maxActive = 0;

    await runBulk(buckets, async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
    });

    expect(maxActive).toBeLessThanOrEqual(config.BULK_CONCURRENCY);
  });

  it("rejects an empty bucket list", async () => {
    await expect(runBulk([], async () => {})).rejects.toThrow(AppError);
  });

  it("rejects a bucket list exceeding MAX_BULK_BUCKETS", async () => {
    const tooMany = Array.from({ length: config.MAX_BULK_BUCKETS + 1 }, (_, i) => `bucket-${i}`);
    await expect(runBulk(tooMany, async () => {})).rejects.toThrow(AppError);
  });
});
