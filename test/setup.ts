import sodium from "libsodium-wrappers";

// Ensures a valid environment configuration exists before any test module
// imports src/config/env.ts (which validates process.env at import time).
process.env.API_KEY ??= "test-api-key";
process.env.NODE_ENV ??= "test";
process.env.ENCRYPTION_REQUIRED ??= "false";

await sodium.ready;
const pair = sodium.crypto_box_keypair();
const testKey = {
  keyId: "test-key-1",
  publicKey: sodium.to_base64(pair.publicKey, sodium.base64_variants.ORIGINAL),
  privateKey: sodium.to_base64(pair.privateKey, sodium.base64_variants.ORIGINAL),
};

// Seed ENCRYPTION_KEYS before config.ts is ever imported by any test file,
// since the parsed config is a frozen singleton computed at first import.
process.env.ENCRYPTION_KEYS ??= JSON.stringify([testKey]);
process.env.ACTIVE_ENCRYPTION_KEY_ID ??= testKey.keyId;

(globalThis as unknown as Record<string, unknown>).__TEST_ENCRYPTION_KEY__ = testKey;
