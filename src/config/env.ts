import "dotenv/config";
import { z } from "zod";

const encryptionKeySchema = z.object({
  keyId: z.string().min(1),
  publicKey: z.string().min(1),
  privateKey: z.string().min(1),
});

function parseJsonArray(name: string, raw: string | undefined) {
  if (!raw || raw.trim() === "") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error(`${name} must be a JSON array`);
    }
    return parsed;
  } catch (err) {
    throw new Error(`Failed to parse ${name} as JSON: ${(err as Error).message}`);
  }
}

const boolFromEnv = z
  .string()
  .optional()
  .transform((v) => v === "true" || v === "1");

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
  LOG_LEVEL: z.string().default("info"),

  API_KEY: z.string().min(1, "API_KEY is required"),

  ENCRYPTION_REQUIRED: boolFromEnv,
  ENCRYPTION_KEYS: z
    .string()
    .optional()
    .transform((raw) => parseJsonArray("ENCRYPTION_KEYS", raw))
    .pipe(z.array(encryptionKeySchema)),
  ACTIVE_ENCRYPTION_KEY_ID: z.string().optional(),

  BULK_CONCURRENCY: z.coerce.number().int().positive().default(10),
  MAX_BULK_BUCKETS: z.coerce.number().int().positive().default(500),
  MAX_RETRIES: z.coerce.number().int().nonnegative().default(3),

  ALLOW_PRIVATE_ENDPOINTS: boolFromEnv,

  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  RATE_LIMIT_WINDOW: z.string().default("1m"),
  BULK_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  LOG_BUCKET_NAMES: z
    .string()
    .optional()
    .transform((v) => v !== "false"),

  BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(1_048_576),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

export const config = Object.freeze(parsed.data);

export type AppConfig = typeof config;
export type EncryptionKeyEntry = z.infer<typeof encryptionKeySchema>;
