import { buildApp } from "./app.js";
import { config } from "./config/env.js";
import { logger } from "./utils/logger.js";

async function main(): Promise<void> {
  const app = await buildApp();
  try {
    await app.listen({ port: config.PORT, host: "0.0.0.0" });
  } catch (err) {
    logger.error({ err }, "Failed to start server");
    process.exitCode = 1;
  }
}

main();
