import { describe, it, expect } from "vitest";
import { AppError, mapS3Error, isNoSuchCorsConfiguration } from "../../src/utils/errors.js";

describe("errors", () => {
  it("passes through AppError fields without marking it retryable", () => {
    const err = new AppError(400, "InvalidEndpoint", "bad endpoint");
    const normalized = mapS3Error(err);
    expect(normalized).toEqual({
      code: "InvalidEndpoint",
      message: "bad endpoint",
      statusCode: 400,
      retryable: false,
    });
  });

  it("marks AccessDenied as non-retryable", () => {
    const err = { name: "AccessDenied", message: "denied", $metadata: { httpStatusCode: 403 } };
    const normalized = mapS3Error(err);
    expect(normalized.retryable).toBe(false);
    expect(normalized.statusCode).toBe(403);
  });

  it("marks SlowDown as retryable", () => {
    const err = { name: "SlowDown", message: "slow down", $metadata: { httpStatusCode: 503 } };
    const normalized = mapS3Error(err);
    expect(normalized.retryable).toBe(true);
  });

  it("marks unknown 5xx errors as retryable by status code", () => {
    const err = { name: "InternalError", message: "oops", $metadata: { httpStatusCode: 500 } };
    const normalized = mapS3Error(err);
    expect(normalized.retryable).toBe(true);
  });

  it("falls back to a generic UnknownError for non-object throwables", () => {
    const normalized = mapS3Error("some string");
    expect(normalized.code).toBe("UnknownError");
    expect(normalized.statusCode).toBe(500);
  });

  it("detects NoSuchCORSConfiguration by name or Code", () => {
    expect(isNoSuchCorsConfiguration({ name: "NoSuchCORSConfiguration" })).toBe(true);
    expect(isNoSuchCorsConfiguration({ Code: "NoSuchCORSConfiguration" })).toBe(true);
    expect(isNoSuchCorsConfiguration({ name: "AccessDenied" })).toBe(false);
    expect(isNoSuchCorsConfiguration(null)).toBe(false);
  });
});
