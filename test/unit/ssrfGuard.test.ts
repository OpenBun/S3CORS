import { describe, it, expect, vi, beforeEach } from "vitest";

const lookupMock = vi.fn();

vi.mock("node:dns", () => ({
  default: { promises: { lookup: lookupMock } },
  promises: { lookup: lookupMock },
}));

const { assertEndpointAllowed } = await import("../../src/services/ssrfGuard.js");
const { AppError } = await import("../../src/utils/errors.js");

describe("ssrfGuard", () => {
  beforeEach(() => {
    lookupMock.mockReset();
  });

  it("rejects endpoints resolving to a loopback address", async () => {
    lookupMock.mockResolvedValue([{ address: "127.0.0.1", family: 4 }]);
    await expect(assertEndpointAllowed("http://internal.example.com")).rejects.toThrow(AppError);
  });

  it("rejects endpoints resolving to the cloud metadata IP", async () => {
    lookupMock.mockResolvedValue([{ address: "169.254.169.254", family: 4 }]);
    await expect(assertEndpointAllowed("http://metadata.example.com")).rejects.toThrow(AppError);
  });

  it("rejects endpoints resolving to a private RFC1918 address", async () => {
    lookupMock.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
    await expect(assertEndpointAllowed("http://internal-service.example.com")).rejects.toThrow(AppError);
  });

  it("allows endpoints that resolve to a public address", async () => {
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
    await expect(assertEndpointAllowed("https://s3.amazonaws.com")).resolves.toBeUndefined();
  });

  it("rejects malformed URLs before attempting DNS resolution", async () => {
    await expect(assertEndpointAllowed("not-a-url")).rejects.toThrow(AppError);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  it("rejects non-http(s) protocols", async () => {
    await expect(assertEndpointAllowed("ftp://example.com")).rejects.toThrow(AppError);
  });
});
