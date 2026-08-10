import sodium from "libsodium-wrappers";
import { config } from "../config/env.js";
import { AppError } from "../utils/errors.js";

let readyPromise: Promise<void> | null = null;

async function ensureReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = sodium.ready;
  }
  await readyPromise;
}

export interface KeyPair {
  keyId: string;
  publicKey: string;
  privateKey: string;
}

/**
 * Generates a new X25519 keypair for use with sealed-box encryption.
 * Returned values are base64-encoded strings suitable for storing in
 * the ENCRYPTION_KEYS environment/secret store.
 */
export async function generateKeyPair(keyId: string): Promise<KeyPair> {
  await ensureReady();
  const pair = sodium.crypto_box_keypair();
  return {
    keyId,
    publicKey: sodium.to_base64(pair.publicKey, sodium.base64_variants.ORIGINAL),
    privateKey: sodium.to_base64(pair.privateKey, sodium.base64_variants.ORIGINAL),
  };
}

/**
 * Encrypts plaintext against a base64-encoded public key using a sealed box.
 * Intended for use by callers (and for tests); the service itself never
 * needs to encrypt with a public key in production request handling.
 */
export async function encryptForPublicKey(publicKeyBase64: string, plaintext: string): Promise<string> {
  await ensureReady();
  const publicKey = sodium.from_base64(publicKeyBase64, sodium.base64_variants.ORIGINAL);
  const sealed = sodium.crypto_box_seal(sodium.from_string(plaintext), publicKey);
  return sodium.to_base64(sealed, sodium.base64_variants.ORIGINAL);
}

function findKey(keyId: string) {
  const entry = config.ENCRYPTION_KEYS.find((k) => k.keyId === keyId);
  if (!entry) {
    throw new AppError(
      400,
      "UnknownEncryptionKeyId",
      "The provided encryptedCredentials.keyId does not match any known encryption key. Fetch the current key from GET /api/v1/public-key.",
    );
  }
  return entry;
}

/**
 * Decrypts a base64 sealed box using the private key identified by keyId.
 * Throws AppError (400) if the keyId is unknown or decryption fails.
 */
export async function decryptWithPrivateKey(keyId: string, ciphertextBase64: string): Promise<string> {
  await ensureReady();
  const entry = findKey(keyId);
  const publicKey = sodium.from_base64(entry.publicKey, sodium.base64_variants.ORIGINAL);
  const privateKey = sodium.from_base64(entry.privateKey, sodium.base64_variants.ORIGINAL);
  const ciphertext = sodium.from_base64(ciphertextBase64, sodium.base64_variants.ORIGINAL);

  const opened = sodium.crypto_box_seal_open(ciphertext, publicKey, privateKey);
  if (!opened) {
    throw new AppError(400, "DecryptionFailed", "Failed to decrypt encryptedCredentials with the specified key.");
  }
  return sodium.to_string(opened);
}

export function getActivePublicKey(): { keyId: string; publicKey: string } {
  const activeId = config.ACTIVE_ENCRYPTION_KEY_ID;
  const entry = activeId
    ? config.ENCRYPTION_KEYS.find((k) => k.keyId === activeId)
    : config.ENCRYPTION_KEYS[0];

  if (!entry) {
    throw new AppError(
      503,
      "EncryptionNotConfigured",
      "No encryption keys are configured on this service. Run the generate-keypair script and set ENCRYPTION_KEYS / ACTIVE_ENCRYPTION_KEY_ID.",
    );
  }
  return { keyId: entry.keyId, publicKey: entry.publicKey };
}
