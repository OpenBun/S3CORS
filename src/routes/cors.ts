import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { requireApiKey } from "../middleware/auth.js";
import { assertEndpointAllowed } from "../services/ssrfGuard.js";
import { resolveCredentials } from "../services/credentials.js";
import { buildS3Client } from "../services/s3Client.js";
import { getCors, putCors, deleteCors } from "../services/corsService.js";
import { runBulk } from "../services/bulkProcessor.js";
import { mapS3Error } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { config } from "../config/env.js";
import {
  getCorsRequestSchema,
  putCorsRequestSchema,
  deleteCorsRequestSchema,
  bulkPutRequestSchema,
  bulkDeleteRequestSchema,
  type CorsRuleInput,
} from "../schemas/cors.schema.js";

function sendZodError(reply: FastifyReply, err: z.ZodError): void {
  reply.code(400).send({
    success: false,
    error: {
      code: "ValidationError",
      message: "Request validation failed.",
      details: err.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message })),
    },
  });
}

function logBucket(bucket: string): string | undefined {
  return config.LOG_BUCKET_NAMES ? bucket : undefined;
}

export async function corsRoutes(app: FastifyInstance): Promise<void> {
  // --- Read CORS (single bucket) ---
  app.post(
    "/api/v1/cors/get",
    {
      preHandler: requireApiKey,
      schema: { description: "Get the CORS configuration for a single bucket.", tags: ["cors"] },
    },
    async (request, reply) => {
      const parsed = getCorsRequestSchema.safeParse(request.body);
      if (!parsed.success) return sendZodError(reply, parsed.error);
      const body = parsed.data;

      try {
        await assertEndpointAllowed(body.endpoint);
        const { accessKeyId, secretAccessKey } = await resolveCredentials(body);
        const client = buildS3Client({
          endpoint: body.endpoint,
          region: body.region,
          accessKeyId,
          secretAccessKey,
          forcePathStyle: body.forcePathStyle,
        });

        const result = await getCors(client, body.bucket);
        return { success: true, bucket: body.bucket, configured: result.configured, rules: result.rules };
      } catch (err) {
        const normalized = mapS3Error(err);
        logger.warn({ op: "cors.get", bucket: logBucket(body.bucket), errorCode: normalized.code }, "cors.get failed");
        reply.code(normalized.statusCode);
        return { success: false, bucket: body.bucket, error: { code: normalized.code, message: normalized.message } };
      }
    },
  );

  // --- Create/update CORS (single bucket) ---
  app.post(
    "/api/v1/cors",
    {
      preHandler: requireApiKey,
      schema: { description: "Create or update the CORS configuration for a single bucket.", tags: ["cors"] },
    },
    async (request, reply) => {
      const parsed = putCorsRequestSchema.safeParse(request.body);
      if (!parsed.success) return sendZodError(reply, parsed.error);
      const body = parsed.data;

      try {
        await assertEndpointAllowed(body.endpoint);
        const { accessKeyId, secretAccessKey } = await resolveCredentials(body);
        const client = buildS3Client({
          endpoint: body.endpoint,
          region: body.region,
          accessKeyId,
          secretAccessKey,
          forcePathStyle: body.forcePathStyle,
        });

        await putCors(client, body.bucket, body.rules as CorsRuleInput[]);
        return { success: true, bucket: body.bucket, action: "updated" };
      } catch (err) {
        const normalized = mapS3Error(err);
        logger.warn({ op: "cors.put", bucket: logBucket(body.bucket), errorCode: normalized.code }, "cors.put failed");
        reply.code(normalized.statusCode);
        return { success: false, bucket: body.bucket, error: { code: normalized.code, message: normalized.message } };
      }
    },
  );

  // --- Delete CORS (single bucket) ---
  app.delete(
    "/api/v1/cors",
    {
      preHandler: requireApiKey,
      schema: { description: "Delete the CORS configuration for a single bucket.", tags: ["cors"] },
    },
    async (request, reply) => {
      const parsed = deleteCorsRequestSchema.safeParse(request.body);
      if (!parsed.success) return sendZodError(reply, parsed.error);
      const body = parsed.data;

      try {
        await assertEndpointAllowed(body.endpoint);
        const { accessKeyId, secretAccessKey } = await resolveCredentials(body);
        const client = buildS3Client({
          endpoint: body.endpoint,
          region: body.region,
          accessKeyId,
          secretAccessKey,
          forcePathStyle: body.forcePathStyle,
        });

        await deleteCors(client, body.bucket);
        return { success: true, bucket: body.bucket, action: "deleted" };
      } catch (err) {
        const normalized = mapS3Error(err);
        logger.warn({ op: "cors.delete", bucket: logBucket(body.bucket), errorCode: normalized.code }, "cors.delete failed");
        reply.code(normalized.statusCode);
        return { success: false, bucket: body.bucket, error: { code: normalized.code, message: normalized.message } };
      }
    },
  );

  // --- Bulk create/update CORS ---
  app.post(
    "/api/v1/cors/bulk",
    {
      preHandler: requireApiKey,
      config: { rateLimit: { max: config.BULK_RATE_LIMIT_MAX, timeWindow: config.RATE_LIMIT_WINDOW } },
      schema: { description: "Create or update the CORS configuration across many buckets with controlled concurrency.", tags: ["cors", "bulk"] },
    },
    async (request, reply) => {
      const parsed = bulkPutRequestSchema.safeParse(request.body);
      if (!parsed.success) return sendZodError(reply, parsed.error);
      const body = parsed.data;

      try {
        await assertEndpointAllowed(body.endpoint);
        const { accessKeyId, secretAccessKey } = await resolveCredentials(body);
        const client = buildS3Client({
          endpoint: body.endpoint,
          region: body.region,
          accessKeyId,
          secretAccessKey,
          forcePathStyle: body.forcePathStyle,
        });

        const result = await runBulk(body.buckets, (bucket) => putCors(client, bucket, body.rules as CorsRuleInput[]));
        if (!result.success) reply.code(207);
        return result;
      } catch (err) {
        const normalized = mapS3Error(err);
        reply.code(normalized.statusCode);
        return { success: false, error: { code: normalized.code, message: normalized.message } };
      }
    },
  );

  // --- Bulk delete CORS ---
  app.post(
    "/api/v1/cors/bulk/delete",
    {
      preHandler: requireApiKey,
      config: { rateLimit: { max: config.BULK_RATE_LIMIT_MAX, timeWindow: config.RATE_LIMIT_WINDOW } },
      schema: { description: "Delete the CORS configuration across many buckets with controlled concurrency.", tags: ["cors", "bulk"] },
    },
    async (request, reply) => {
      const parsed = bulkDeleteRequestSchema.safeParse(request.body);
      if (!parsed.success) return sendZodError(reply, parsed.error);
      const body = parsed.data;

      try {
        await assertEndpointAllowed(body.endpoint);
        const { accessKeyId, secretAccessKey } = await resolveCredentials(body);
        const client = buildS3Client({
          endpoint: body.endpoint,
          region: body.region,
          accessKeyId,
          secretAccessKey,
          forcePathStyle: body.forcePathStyle,
        });

        const result = await runBulk(body.buckets, (bucket) => deleteCors(client, bucket));
        if (!result.success) reply.code(207);
        return result;
      } catch (err) {
        const normalized = mapS3Error(err);
        reply.code(normalized.statusCode);
        return { success: false, error: { code: normalized.code, message: normalized.message } };
      }
    },
  );
}
