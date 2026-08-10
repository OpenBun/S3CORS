import pino from "pino";
import { config } from "../config/env.js";

export const logger = pino({
  level: config.LOG_LEVEL,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.body.accessKeyId",
      "req.body.secretAccessKey",
      "req.body.encryptedCredentials",
      "*.accessKeyId",
      "*.secretAccessKey",
      "*.encryptedCredentials",
      "*.authorization",
      "*.Authorization",
    ],
    censor: "[REDACTED]",
  },
});
