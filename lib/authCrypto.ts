"use client";

export type EncryptedAuthPayload = {
  sessionToken: string;
  encryptedKey: string;
  iv: string;
  encryptedData: string;
};

let cachedSession: { sessionToken: string; publicKey: string; expiresAt: number } | null = null;

function supportsAuthEncryption() {
  if (typeof window === "undefined") return false;
  return Boolean(window.crypto?.subtle);
}

function stringToUint8Array(value: string) {
  return new TextEncoder().encode(value);
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function pemToArrayBuffer(pem: string) {
  const base64 = pem
    .replace("-----BEGIN PUBLIC KEY-----", "")
    .replace("-----END PUBLIC KEY-----", "")
    .replace(/\s/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

export async function prepareAuthEncryptionSession(forceRefresh = false) {
  if (!supportsAuthEncryption()) {
    cachedSession = null;
    throw new Error("crypto_unsupported");
  }
  const now = Date.now();
  if (!forceRefresh && cachedSession && cachedSession.expiresAt - 10_000 > now) return;

  const res = await fetch("/api/auth/encryption-session");
  const data = await res.json();
  if (!res.ok || !data.sessionToken || !data.publicKey) throw new Error("encryption_session");
  cachedSession = {
    sessionToken: data.sessionToken as string,
    publicKey: data.publicKey as string,
    expiresAt: now + Number(data.expiresInSeconds || 600) * 1000,
  };
}

export async function encryptAuthPayload(payload: object): Promise<EncryptedAuthPayload> {
  await prepareAuthEncryptionSession();
  if (!cachedSession) throw new Error("encryption_session");

  const importedPublicKey = await window.crypto.subtle.importKey(
    "spki",
    pemToArrayBuffer(cachedSession.publicKey),
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"],
  );
  const aesKey = await window.crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encryptedData = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aesKey,
    stringToUint8Array(JSON.stringify(payload)),
  );
  const rawAesKey = await window.crypto.subtle.exportKey("raw", aesKey);
  const encryptedAesKey = await window.crypto.subtle.encrypt({ name: "RSA-OAEP" }, importedPublicKey, rawAesKey);
  const encryptedPayload = {
    sessionToken: cachedSession.sessionToken,
    encryptedKey: arrayBufferToBase64(encryptedAesKey),
    iv: arrayBufferToBase64(iv.buffer),
    encryptedData: arrayBufferToBase64(encryptedData),
  };
  cachedSession = null;
  return encryptedPayload;
}

export async function postEncryptedAuth(url: string, payload: object, init: RequestInit = {}) {
  const encryptedPayload = await encryptAuthPayload(payload);
  return fetch(url, {
    ...init,
    method: init.method || "POST",
    headers: { "content-type": "application/json", ...(init.headers || {}) },
    body: JSON.stringify({ encryptedPayload }),
  });
}
