import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { configDir } from "./paths.mjs";

const FILE_PREFIX = "enc:v1:";
const SAFE_PREFIX = "safe:";

function safeStorage() {
  if (!process.versions.electron) return null;
  try {
    const { safeStorage } = createRequire(import.meta.url)("electron");
    if (safeStorage?.isEncryptionAvailable?.()) return safeStorage;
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

export function secretUsesPreferredStore(value) {
  if (safeStorage()) return typeof value === "string" && value.startsWith(SAFE_PREFIX);
  return typeof value === "string" && value.startsWith(FILE_PREFIX);
}

export async function sealSecret(plain) {
  const text = String(plain || "");
  const store = safeStorage();
  if (store) return `${SAFE_PREFIX}${store.encryptString(text).toString("base64")}`;
  const key = await fileKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return `${FILE_PREFIX}${Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64")}`;
}

export async function openSecret(stored) {
  if (typeof stored !== "string" || !stored) return "";
  if (stored.startsWith(SAFE_PREFIX)) {
    const store = safeStorage();
    if (!store) throw new Error("secret");
    return store.decryptString(Buffer.from(stored.slice(SAFE_PREFIX.length), "base64"));
  }
  if (stored.startsWith(FILE_PREFIX)) {
    const key = await fileKey();
    const buf = Buffer.from(stored.slice(FILE_PREFIX.length), "base64");
    const decipher = createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
  }
  return stored;
}
