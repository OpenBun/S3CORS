import { describe, it, expect } from "vitest";
import { encryptForPublicKey, decryptWithPrivateKey, getActivePublicKey } from "../../src/services/encryption.js";

const testKey = (globalThis as { __TEST_ENCRYPTION_KEY__?: { keyId: string; publicKey: string; privateKey: string } })
  .__TEST_ENCRYPTION_KEY__;

if (!testKey) {
  throw new Error("Test setup did not seed __TEST_ENCRYPTION_KEY__");
}

describe("encryption service", () => {
  it("round-trips plaintext through sealed-box encrypt/decrypt", async () => {
    const plaintext = JSON.stringify({ accessKeyId: "AKIAEXAMPLE", secretAccessKey: "s3cr3t" });
    const ciphertext = await encryptForPublicKey(testKey.publicKey, plaintext);
    expect(ciphertext).not.toContain("s3cr3t");

    const decrypted = await decryptWithPrivateKey(testKey.keyId, ciphertext);
    expect(decrypted).toBe(plaintext);
  });

  it("exposes the active public key", () => {
    const active = getActivePublicKey();
    expect(active.keyId).toBe(testKey.keyId);
    expect(active.publicKey).toBe(testKey.publicKey);
  });

  it("rejects decryption with an unknown keyId", async () => {
    await expect(decryptWithPrivateKey("unknown-key-id", "irrelevant")).rejects.toThrow();
  });

  it("rejects decryption with a corrupted ciphertext", async () => {
    const plaintext = JSON.stringify({ accessKeyId: "AKIAEXAMPLE", secretAccessKey: "s3cr3t" });
    const ciphertext = await encryptForPublicKey(testKey.publicKey, plaintext);
    const tampered = ciphertext.slice(0, -4) + "AAAA";
    await expect(decryptWithPrivateKey(testKey.keyId, tampered)).rejects.toThrow();
  });
});
