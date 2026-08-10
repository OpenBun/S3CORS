import { config } from "../config/env.js";
import { AppError } from "../utils/errors.js";
import { decryptWithPrivateKey } from "./encryption.js";

export interface ResolvedCredentials {
  accessKeyId: string;
  secretAccessKey: string;
}

interface CredentialsInput {
  accessKeyId?: string;
  secretAccessKey?: string;
  encryptedCredentials?: { keyId: string; data: string };
}

/**
 * Resolves the S3 credentials to use for this request, decrypting
 * encryptedCredentials if present. Never logs the resolved values.
 */
export async function resolveCredentials(input: CredentialsInput): Promise<ResolvedCredentials> {
  if (input.encryptedCredentials) {
    if (input.accessKeyId || input.secretAccessKey) {
      throw new AppError(
        400,
        "AmbiguousCredentials",
        "Provide either encryptedCredentials or plaintext accessKeyId/secretAccessKey, not both.",
      );
    }
    const plaintext = await decryptWithPrivateKey(
      input.encryptedCredentials.keyId,
      input.encryptedCredentials.data,
    );
    const parsed = JSON.parse(plaintext) as { accessKeyId?: string; secretAccessKey?: string };
    if (!parsed.accessKeyId || !parsed.secretAccessKey) {
      throw new AppError(
        400,
        "InvalidEncryptedPayload",
        "Decrypted credentials payload must contain accessKeyId and secretAccessKey.",
      );
    }
    return { accessKeyId: parsed.accessKeyId, secretAccessKey: parsed.secretAccessKey };
  }

  if (config.ENCRYPTION_REQUIRED) {
    throw new AppError(
      400,
      "EncryptionRequired",
      "This service requires encryptedCredentials. Fetch the public key from GET /api/v1/public-key and encrypt accessKeyId/secretAccessKey before sending.",
    );
  }

  if (!input.accessKeyId || !input.secretAccessKey) {
    throw new AppError(400, "MissingCredentials", "accessKeyId and secretAccessKey are required.");
  }

  return { accessKeyId: input.accessKeyId, secretAccessKey: input.secretAccessKey };
}
