import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { callUpstream } from "./lib/upstreamClient.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4000;

const app = Fastify({ logger: true, bodyLimit: 1_048_576 });

await app.register(fastifyStatic, {
  root: path.join(__dirname, "public"),
});

app.get("/health", async () => ({ status: "ok" }));

function credsFromBody(body) {
  const { accessKeyId, secretAccessKey, ...rest } = body || {};
  if (!accessKeyId || !secretAccessKey) {
    throw Object.assign(new Error("accessKeyId and secretAccessKey are required."), { statusCode: 400 });
  }
  return { accessKeyId, secretAccessKey, rest };
}

function forward(reply, status, body) {
  reply.code(status).send(body);
}

app.post("/api/cors/get", async (request, reply) => {
  try {
    const { accessKeyId, secretAccessKey, rest } = credsFromBody(request.body);
    const { status, body } = await callUpstream("POST", "/api/v1/cors/get", { accessKeyId, secretAccessKey, ...rest });
    forward(reply, status, body);
  } catch (err) {
    reply.code(err.statusCode || 502).send({ success: false, error: { code: "WebappError", message: err.message } });
  }
});

app.post("/api/cors", async (request, reply) => {
  try {
    const { accessKeyId, secretAccessKey, rest } = credsFromBody(request.body);
    const { status, body } = await callUpstream("POST", "/api/v1/cors", { accessKeyId, secretAccessKey, ...rest });
    forward(reply, status, body);
  } catch (err) {
    reply.code(err.statusCode || 502).send({ success: false, error: { code: "WebappError", message: err.message } });
  }
});

app.post("/api/cors/delete", async (request, reply) => {
  try {
    const { accessKeyId, secretAccessKey, rest } = credsFromBody(request.body);
    const { status, body } = await callUpstream("DELETE", "/api/v1/cors", { accessKeyId, secretAccessKey, ...rest });
    forward(reply, status, body);
  } catch (err) {
    reply.code(err.statusCode || 502).send({ success: false, error: { code: "WebappError", message: err.message } });
  }
});

app.post("/api/cors/bulk", async (request, reply) => {
  try {
    const { accessKeyId, secretAccessKey, rest } = credsFromBody(request.body);
    const { status, body } = await callUpstream("POST", "/api/v1/cors/bulk", { accessKeyId, secretAccessKey, ...rest });
    forward(reply, status, body);
  } catch (err) {
    reply.code(err.statusCode || 502).send({ success: false, error: { code: "WebappError", message: err.message } });
  }
});

app.post("/api/cors/bulk/delete", async (request, reply) => {
  try {
    const { accessKeyId, secretAccessKey, rest } = credsFromBody(request.body);
    const { status, body } = await callUpstream("POST", "/api/v1/cors/bulk/delete", { accessKeyId, secretAccessKey, ...rest });
    forward(reply, status, body);
  } catch (err) {
    reply.code(err.statusCode || 502).send({ success: false, error: { code: "WebappError", message: err.message } });
  }
});

try {
  await app.listen({ port: PORT, host: "0.0.0.0" });
} catch (err) {
  app.log.error(err);
  process.exitCode = 1;
}
