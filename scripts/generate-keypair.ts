import crypto from "node:crypto";
import { generateKeyPair } from "../src/services/encryption.js";

async function main(): Promise<void> {
  const keyId = process.argv[2] ?? `key-${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString("hex")}`;
  const pair = await generateKeyPair(keyId);

  process.stdout.write("\nGenerated a new encryption keypair.\n");
  process.stdout.write("Add the following entry to your ENCRYPTION_KEYS secret store:\n\n");
  process.stdout.write(`${JSON.stringify(pair, null, 2)}\n\n`);
  process.stdout.write(
    "Merge this into the ENCRYPTION_KEYS JSON array (keep prior keys during a rotation grace period),\n" +
      `and set ACTIVE_ENCRYPTION_KEY_ID=${pair.keyId} once ready to make it the active key.\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`Failed to generate keypair: ${(err as Error).message}\n`);
  process.exitCode = 1;
});
