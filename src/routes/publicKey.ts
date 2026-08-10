import type { FastifyInstance } from "fastify";
import { requireApiKey } from "../middleware/auth.js";
import { getActivePublicKey } from "../services/encryption.js";

export async function publicKeyRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    "/api/v1/public-key",
    {
      preHandler: requireApiKey,
      schema: {
        description: "Returns the current public key used to encrypt S3 credentials before sending them to this API.",
        tags: ["encryption"],
      },
    },
    async () => {
      const { keyId, publicKey } = getActivePublicKey();
      return { success: true, keyId, publicKey };
    },
  );
}
