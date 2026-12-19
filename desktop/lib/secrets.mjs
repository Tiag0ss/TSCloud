import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { configDir } from "./paths.mjs";

const FILE_PREFIX = "enc:v1:";
const SAFE_PREFIX = "safe:";

function electronSafeStorage() {
  if (!process.versions.electron) return null;
  try {
    return createRequire(import.meta.url)("electron").safeStorage || null;
  } catch {
    return null;
  }
}

async function safeStorage() {
  const store = electronSafeStorage();
  if (!store?.isAsyncEncryptionAvailable) return null;
  try {
    if (await store.isAsyncEncryptionAvailable()) return store;
  } catch {
    return null;
  }
  return null;
}

async function fileKey() {
  const dir = configDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const file = path.join(dir, "account.key");
  try {
    const key = await readFile(file);
    if (key.length === 32) {
      await chmod(file, 0o600);
      return key;
    }
  } catch (error) {
    if (!error || error.code !== "ENOENT") throw error;
  }
  const key = randomBytes(32);
  await writeFile(file, key, { mode: 0o600 });
  await chmod(file, 0o600);
  return key;
}

export function secretSealed(value) {
  return typeof value === "string" && (value.startsWith(SAFE_PREFIX) || value.startsWith(FILE_PREFIX));
}

export async function secretUsesPreferredStore(value) {
  if (await safeStorage()) return typeof value === "string" && value.startsWith(SAFE_PREFIX);
  return typeof value === "string" && value.startsWith(FILE_PREFIX);
}

export async function sealSecret(plain) {
  const text = String(plain || "");
  const store = await safeStorage();
  if (store) return `${SAFE_PREFIX}${(await store.encryptStringAsync(text)).toString("base64")}`;
  const key = await fileKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return `${FILE_PREFIX}${Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64")}`;
}

export async function openSecret(stored) {
  if (typeof stored !== "string" || !stored) return { value: "", refresh: false };
  if (stored.startsWith(SAFE_PREFIX)) {
    const store = await safeStorage();
    if (!store) throw new Error("secret");
    const opened = await store.decryptStringAsync(Buffer.from(stored.slice(SAFE_PREFIX.length), "base64"));
    return { value: opened.result, refresh: Boolean(opened.shouldReEncrypt) };
  }
  if (stored.startsWith(FILE_PREFIX)) {
    const key = await fileKey();
    const buf = Buffer.from(stored.slice(FILE_PREFIX.length), "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    const value = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
    return { value, refresh: false };
  }
  return { value: stored, refresh: true };
}
