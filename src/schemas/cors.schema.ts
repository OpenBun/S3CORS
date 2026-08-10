import { z } from "zod";

const encryptedCredentialsSchema = z.object({
  keyId: z.string().min(1),
  data: z.string().min(1),
});

const credentialsShape = {
  endpoint: z.url(),
  region: z.string().default("us-east-1"),
  forcePathStyle: z.boolean().default(false),
  accessKeyId: z.string().min(1).optional(),
  secretAccessKey: z.string().min(1).optional(),
  encryptedCredentials: encryptedCredentialsSchema.optional(),
};

function credentialsRefinement(
  val: {
    accessKeyId?: string;
    secretAccessKey?: string;
    encryptedCredentials?: unknown;
  },
  ctx: z.RefinementCtx,
) {
  const hasPlaintext = Boolean(val.accessKeyId && val.secretAccessKey);
  const hasEncrypted = Boolean(val.encryptedCredentials);

  if (!hasPlaintext && !hasEncrypted) {
    ctx.addIssue({
      code: "custom",
      message: "Provide either encryptedCredentials, or both accessKeyId and secretAccessKey.",
      path: ["encryptedCredentials"],
    });
  }
  if (val.accessKeyId && !val.secretAccessKey) {
    ctx.addIssue({
      code: "custom",
      message: "secretAccessKey is required when accessKeyId is provided.",
      path: ["secretAccessKey"],
    });
  }
  if (val.secretAccessKey && !val.accessKeyId) {
    ctx.addIssue({
      code: "custom",
      message: "accessKeyId is required when secretAccessKey is provided.",
      path: ["accessKeyId"],
    });
  }
}

const bucketNameSchema = z.string().min(3).max(255);

export const corsRuleSchema = z.object({
  AllowedMethods: z.array(z.enum(["GET", "PUT", "POST", "DELETE", "HEAD"])).min(1),
  AllowedOrigins: z.array(z.string().min(1)).min(1),
  AllowedHeaders: z.array(z.string()).optional(),
  ExposeHeaders: z.array(z.string()).optional(),
  MaxAgeSeconds: z.number().int().nonnegative().optional(),
});

export const getCorsRequestSchema = z
  .object({
    ...credentialsShape,
    bucket: bucketNameSchema,
  })
  .superRefine(credentialsRefinement);

export const putCorsRequestSchema = z
  .object({
    ...credentialsShape,
    bucket: bucketNameSchema,
    rules: z.array(corsRuleSchema).min(1),
  })
  .superRefine(credentialsRefinement);

export const deleteCorsRequestSchema = z
  .object({
    ...credentialsShape,
    bucket: bucketNameSchema,
  })
  .superRefine(credentialsRefinement);

export const bulkPutRequestSchema = z
  .object({
    ...credentialsShape,
    buckets: z.array(bucketNameSchema).min(1),
    rules: z.array(corsRuleSchema).min(1),
  })
  .superRefine(credentialsRefinement);

export const bulkDeleteRequestSchema = z
  .object({
    ...credentialsShape,
    buckets: z.array(bucketNameSchema).min(1),
  })
  .superRefine(credentialsRefinement);

export type GetCorsRequest = z.infer<typeof getCorsRequestSchema>;
export type PutCorsRequest = z.infer<typeof putCorsRequestSchema>;
export type DeleteCorsRequest = z.infer<typeof deleteCorsRequestSchema>;
export type BulkPutRequest = z.infer<typeof bulkPutRequestSchema>;
export type BulkDeleteRequest = z.infer<typeof bulkDeleteRequestSchema>;
export type CorsRuleInput = z.infer<typeof corsRuleSchema>;
