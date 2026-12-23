import { constants, generateKeyPairSync, privateDecrypt, randomUUID, createDecipheriv } from "node:crypto";

export type EncryptedAuthPayload = {
  sessionToken: string;
  encryptedKey: string;
  iv: string;
  encryptedData: string;
};

const TTL_MS = 10 * 60 * 1000;
const sessions = new Map<string, { privateKey: string; expiresAt: number }>();

function cleanup() {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(token);
  }
}

export function createEncryptionSession() {
  cleanup();
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const sessionToken = randomUUID();
  sessions.set(sessionToken, { privateKey, expiresAt: Date.now() + TTL_MS });
  return {
    sessionToken,
    publicKey,
    expiresInSeconds: Math.floor(TTL_MS / 1000),
  };
}

function decodeBase64(value: string) {
  return Buffer.from(value, "base64");
}

export function decryptAuthPayload(payload: EncryptedAuthPayload): Record<string, unknown> {
  cleanup();
  const session = sessions.get(payload.sessionToken);
  if (!session || session.expiresAt <= Date.now()) {
    throw new Error("encryption_session_expired");
  }
  if (!payload.encryptedKey || !payload.iv || !payload.encryptedData) {
    throw new Error("encryption_payload_invalid");
  }

  const aesKey = privateDecrypt(
    {
      key: session.privateKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    decodeBase64(payload.encryptedKey),
  );

  const encryptedPayload = decodeBase64(payload.encryptedData);
  if (encryptedPayload.length < 17) throw new Error("encryption_payload_invalid");
  const authTag = encryptedPayload.subarray(encryptedPayload.length - 16);
  const cipherText = encryptedPayload.subarray(0, encryptedPayload.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", aesKey, decodeBase64(payload.iv));
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(cipherText), decipher.final()]).toString("utf8");
  sessions.delete(payload.sessionToken);

  const value: unknown = JSON.parse(decrypted);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("encryption_payload_invalid");
  }
  return value as Record<string, unknown>;
}

export function readSensitiveBody(body: Record<string, unknown>): Record<string, unknown> {
  return readEncryptedAuthBody(body);
}

export function readEncryptedAuthBody(body: Record<string, unknown>): Record<string, unknown> {
  const encrypted = body.encryptedPayload;
  if (!encrypted || typeof encrypted !== "object" || Array.isArray(encrypted)) {
    throw new Error("encryption_required");
  }
  const payload = encrypted as Record<string, unknown>;
  return decryptAuthPayload({
    sessionToken: typeof payload.sessionToken === "string" ? payload.sessionToken : "",
    encryptedKey: typeof payload.encryptedKey === "string" ? payload.encryptedKey : "",
    iv: typeof payload.iv === "string" ? payload.iv : "",
    encryptedData: typeof payload.encryptedData === "string" ? payload.encryptedData : "",
  });
}

export function encryptionSessionCount() {
  cleanup();
  return sessions.size;
}
