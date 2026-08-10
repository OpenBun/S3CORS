import crypto from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { config } from "../config/env.js";

function timingSafeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Compare against a same-length buffer to keep timing constant
    // regardless of the caller-supplied value's length.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Fastify preHandler enforcing 'Authorization: Bearer <API_KEY>' on all
 * routes it's registered against. Uses a timing-safe comparison to avoid
 * leaking key length/content via response-time side channels.
 */
export function requireApiKey(request: FastifyRequest, reply: FastifyReply, done: (err?: Error) => void): void {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    reply.code(401).send({
      success: false,
      error: { code: "Unauthorized", message: "Missing or malformed Authorization header." },
    });
    return;
  }

  const token = header.slice("Bearer ".length);
  if (!timingSafeEqual(token, config.API_KEY)) {
    reply.code(401).send({
      success: false,
      error: { code: "Unauthorized", message: "Invalid API key." },
    });
    return;
  }

  done();
}
