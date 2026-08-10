import dns from "node:dns";
import ipaddr from "ipaddr.js";
import { config } from "../config/env.js";
import { AppError } from "../utils/errors.js";

const dnsLookup = dns.promises.lookup;

/**
 * Returns true if the given IP address is within a private, loopback,
 * link-local, or otherwise non-public range.
 */
function isPrivateOrReservedIp(ip: string): boolean {
  try {
    const addr = ipaddr.process(ip);
    const range = addr.range();
    // ipaddr.js classifies addresses into ranges like 'private', 'loopback',
    // 'linkLocal', 'uniqueLocal', 'carrierGradeNat', 'reserved', etc.
    // 'unicast' (IPv6) / 'unicast' or unclassified public ranges are allowed.
    const disallowedRanges = new Set([
      "private",
      "loopback",
      "linkLocal",
      "uniqueLocal",
      "carrierGradeNat",
      "reserved",
      "broadcast",
      "unspecified",
    ]);
    return disallowedRanges.has(range);
  } catch {
    // If we can't parse it, err on the side of caution and block it.
    return true;
  }
}

/**
 * Validates that the given endpoint URL does not resolve to a private,
 * loopback, or link-local address, closing DNS-rebinding style SSRF gaps.
 * Honors ALLOW_PRIVATE_ENDPOINTS to permit self-hosted setups (e.g. MinIO)
 * that intentionally use internal addresses.
 */
export async function assertEndpointAllowed(endpointUrl: string): Promise<void> {
  let parsed: URL;
  try {
    parsed = new URL(endpointUrl);
  } catch {
    throw new AppError(400, "InvalidEndpoint", "The provided endpoint is not a valid URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AppError(400, "InvalidEndpoint", "The endpoint must use http or https.");
  }

  if (config.ALLOW_PRIVATE_ENDPOINTS) {
    return;
  }

  let addresses: { address: string }[];
  try {
    addresses = await dnsLookup(parsed.hostname, { all: true });
  } catch {
    throw new AppError(400, "EndpointResolutionFailed", "Failed to resolve the endpoint hostname.");
  }

  if (addresses.length === 0) {
    throw new AppError(400, "EndpointResolutionFailed", "The endpoint hostname did not resolve to any address.");
  }

  for (const { address } of addresses) {
    if (isPrivateOrReservedIp(address)) {
      throw new AppError(
        400,
        "EndpointNotAllowed",
        "The endpoint resolves to a private, loopback, or link-local address. Set ALLOW_PRIVATE_ENDPOINTS=true if this is intentional (e.g. a self-hosted MinIO instance).",
      );
    }
  }
}
