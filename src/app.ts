import Fastify, { type FastifyInstance, type FastifyError } from "fastify";
import fastifySwagger from "@fastify/swagger";
import fastifySwaggerUi from "@fastify/swagger-ui";
import fastifyRateLimit from "@fastify/rate-limit";
import { config } from "./config/env.js";
import { AppError, mapS3Error } from "./utils/errors.js";
import { healthRoutes } from "./routes/health.js";
import { publicKeyRoutes } from "./routes/publicKey.js";
import { corsRoutes } from "./routes/cors.js";

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: config.LOG_LEVEL,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.body.accessKeyId",
          "req.body.secretAccessKey",
          "req.body.encryptedCredentials",
        ],
        censor: "[REDACTED]",
      },
    },
    bodyLimit: config.BODY_LIMIT_BYTES,
    requestTimeout: config.REQUEST_TIMEOUT_MS,
    trustProxy: true,
  });

  await app.register(fastifySwagger, {
    openapi: {
      info: {
        title: "S3 CORS API Manager",
        description: "Stateless API for managing CORS configuration on S3-compatible buckets.",
        version: "1.0.0",
      },
      components: {
        securitySchemes: {
          apiKey: { type: "http", scheme: "bearer" },
        },
      },
      security: [{ apiKey: [] }],
    },
  });
  await app.register(fastifySwaggerUi, { routePrefix: "/api/docs" });

  await app.register(fastifyRateLimit, {
    global: true,
    max: config.RATE_LIMIT_MAX,
    timeWindow: config.RATE_LIMIT_WINDOW,
  });

  // Global error handler: never leak stack traces, credentials, or
  // internal details in responses.
  app.setErrorHandler((err: FastifyError | AppError, request, reply) => {
    if ((err as FastifyError).statusCode === 429) {
      reply.code(429).send({
        success: false,
        error: { code: "TooManyRequests", message: err.message },
      });
      return;
    }

    if (err instanceof AppError) {
      reply.code(err.statusCode).send({
        success: false,
        error: { code: err.code, message: err.message },
      });
      return;
    }

    const normalized = mapS3Error(err);
    request.log.error({ errorCode: normalized.code }, "unhandled error");
    reply.code(normalized.statusCode >= 400 ? normalized.statusCode : 500).send({
      success: false,
      error: { code: normalized.code, message: normalized.message },
    });
  });

  await app.register(healthRoutes);
  await app.register(publicKeyRoutes);
  await app.register(corsRoutes);

  return app;
}
