import { describe, it, expect } from "vitest";
import {
  getCorsRequestSchema,
  putCorsRequestSchema,
  bulkPutRequestSchema,
} from "../../src/schemas/cors.schema.js";

const baseRule = {
  AllowedMethods: ["GET", "HEAD"],
  AllowedOrigins: ["https://example.com"],
};

describe("cors.schema", () => {
  it("accepts plaintext credentials and applies default region", () => {
    const result = getCorsRequestSchema.parse({
      endpoint: "https://s3.amazonaws.com",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret",
      bucket: "my-bucket",
    });
    expect(result.region).toBe("us-east-1");
    expect(result.forcePathStyle).toBe(false);
  });

  it("accepts encryptedCredentials in place of plaintext", () => {
    const result = getCorsRequestSchema.parse({
      endpoint: "https://s3.amazonaws.com",
      encryptedCredentials: { keyId: "k1", data: "base64data" },
      bucket: "my-bucket",
    });
    expect(result.encryptedCredentials?.keyId).toBe("k1");
  });

  it("rejects a request with neither plaintext nor encrypted credentials", () => {
    const result = getCorsRequestSchema.safeParse({
      endpoint: "https://s3.amazonaws.com",
      bucket: "my-bucket",
    });
    expect(result.success).toBe(false);
  });

  it("rejects accessKeyId without secretAccessKey", () => {
    const result = getCorsRequestSchema.safeParse({
      endpoint: "https://s3.amazonaws.com",
      accessKeyId: "AKIAEXAMPLE",
      bucket: "my-bucket",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid endpoint URL", () => {
    const result = getCorsRequestSchema.safeParse({
      endpoint: "not-a-url",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret",
      bucket: "my-bucket",
    });
    expect(result.success).toBe(false);
  });

  it("requires at least one CORS rule for put requests", () => {
    const result = putCorsRequestSchema.safeParse({
      endpoint: "https://s3.amazonaws.com",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret",
      bucket: "my-bucket",
      rules: [],
    });
    expect(result.success).toBe(false);
  });

  it("rejects unknown AllowedMethods values", () => {
    const result = putCorsRequestSchema.safeParse({
      endpoint: "https://s3.amazonaws.com",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret",
      bucket: "my-bucket",
      rules: [{ ...baseRule, AllowedMethods: ["TRACE"] }],
    });
    expect(result.success).toBe(false);
  });

  it("accepts a valid bulk put request", () => {
    const result = bulkPutRequestSchema.parse({
      endpoint: "https://s3.amazonaws.com",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret",
      buckets: ["bucket-1", "bucket-2"],
      rules: [baseRule],
    });
    expect(result.buckets).toHaveLength(2);
  });

  it("rejects an empty buckets array for bulk requests", () => {
    const result = bulkPutRequestSchema.safeParse({
      endpoint: "https://s3.amazonaws.com",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret",
      buckets: [],
      rules: [baseRule],
    });
    expect(result.success).toBe(false);
  });
});
