import { createPublicKey, publicEncrypt, randomBytes, createCipheriv, constants } from "node:crypto";

function toBase64(buffer) {
  return Buffer.from(buffer).toString("base64");
}

function pemToKey(pem) {
  return createPublicKey(pem);
}

export async function encryptAuthPayload(server, payload) {
  const res = await fetch(`${server}/api/auth/encryption-session`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.sessionToken || !data.publicKey) {
    throw new Error("encryption_session");
  }

  const aesKey = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
  const plain = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const encryptedData = Buffer.concat([encrypted, authTag]);

  const encryptedKey = publicEncrypt(
    {
      key: pemToKey(data.publicKey),
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    aesKey,
  );

  return {
    sessionToken: data.sessionToken,
    encryptedKey: toBase64(encryptedKey),
    iv: toBase64(iv),
    encryptedData: toBase64(encryptedData),
  };
}
