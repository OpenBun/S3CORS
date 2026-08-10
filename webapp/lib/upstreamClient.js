import sodium from "libsodium-wrappers";

const API_URL = (process.env.S3CORS_API_URL || "").replace(/\/+$/, "");
const API_KEY = process.env.S3CORS_API_KEY || "";

if (!API_URL || !API_KEY) {
  throw new Error("S3CORS_API_URL and S3CORS_API_KEY must be set (see .env.example).");
}

let sodiumReady = false;
let cachedPublicKey = null; // { keyId, publicKey }

async function ensureSodiumReady() {
  if (!sodiumReady) {
    await sodium.ready;
    sodiumReady = true;
  }
}

function authHeaders() {
  return {
    Authorization: `Bearer ${API_KEY}`,
    "Content-Type": "application/json",
  };
}

/**
 * Fetches (and caches) the S3CORS API's active encryption public key.
 * Forces a refresh on request, used to recover from key rotation.
 */
async function getPublicKey(forceRefresh = false) {
  if (cachedPublicKey && !forceRefresh) return cachedPublicKey;

  const res = await fetch(`${API_URL}/api/v1/public-key`, { headers: authHeaders() });
  const body = await res.json();
  if (!res.ok || !body.success) {
    throw new Error(body?.error?.message || "Failed to fetch encryption public key from S3CORS API.");
  }
  cachedPublicKey = { keyId: body.keyId, publicKey: body.publicKey };
  return cachedPublicKey;
}

/**
 * Encrypts accessKeyId/secretAccessKey with the S3CORS API's public key
 * (sealed box). This happens entirely server-side -- the browser never
 * handles the public key or the encryption step.
 */
async function encryptCredentials(accessKeyId, secretAccessKey) {
  await ensureSodiumReady();
  const { keyId, publicKey } = await getPublicKey();

  const seal = (pubKeyB64) => {
    const pubKey = sodium.from_base64(pubKeyB64, sodium.base64_variants.ORIGINAL);
    const plaintext = sodium.from_string(JSON.stringify({ accessKeyId, secretAccessKey }));
    const sealed = sodium.crypto_box_seal(plaintext, pubKey);
    return sodium.to_base64(sealed, sodium.base64_variants.ORIGINAL);
  };

  return { keyId, data: seal(publicKey) };
}

/**
 * Calls an S3CORS API endpoint, encrypting credentials first. Retries the
 * encryption step once with a freshly-fetched public key if the upstream
 * rejects the keyId (covers key rotation on the S3CORS side).
 */
export async function callUpstream(method, path, { accessKeyId, secretAccessKey, ...rest }) {
  await ensureSodiumReady();

  let encryptedCredentials = await encryptCredentials(accessKeyId, secretAccessKey);
  let res = await sendRequest(method, path, { ...rest, encryptedCredentials });
  let body = await res.json();

  if (!res.ok && body?.error?.code === "UnknownEncryptionKeyId") {
    await getPublicKey(true);
    encryptedCredentials = await encryptCredentials(accessKeyId, secretAccessKey);
    res = await sendRequest(method, path, { ...rest, encryptedCredentials });
    body = await res.json();
  }

  return { status: res.status, body };
}

async function sendRequest(method, path, jsonBody) {
  return fetch(`${API_URL}${path}`, {
    method,
    headers: authHeaders(),
    body: JSON.stringify(jsonBody),
  });
}
