import path from "node:path";

export function dbConfig() {
  const password = process.env.DB_PASSWORD;
  if (!password) throw new Error("DB_PASSWORD is not set");
  return {
    host: process.env.DB_HOST?.trim() || "127.0.0.1",
    port: Number(process.env.DB_PORT?.trim() || "3306"),
    user: process.env.DB_USER?.trim() || "tscloud",
    password,
    database: process.env.DB_NAME?.trim() || "tscloud",
  };
}

export function dataDir() {
  return path.resolve(/* turbopackIgnore: true */ process.env.DATA_DIR?.trim() || "./data/files");
}

export function masterKeyPath() {
  return path.resolve(/* turbopackIgnore: true */ process.env.MASTER_KEY_PATH?.trim() || "./keys/master.key");
}

export function masterUnlockPath() {
  if (process.platform === "win32") return "\\\\.\\pipe\\tscloud-master";
  return "/tmp/tscloud-master.sock";
}

export function onlyOfficeUrl() {
  return (process.env.ONLYOFFICE_URL?.trim() || "http://127.0.0.1:8088").replace(/\/$/, "");
}

export function onlyOfficeInternalUrl() {
  return (process.env.ONLYOFFICE_INTERNAL_URL?.trim() || onlyOfficeUrl()).replace(/\/$/, "");
}

export function onlyOfficeJwtSecret() {
  const secret = process.env.ONLYOFFICE_JWT_SECRET?.trim() || "";
  if (secret.length < 16) throw new Error("ONLYOFFICE_JWT_SECRET is not set");
  return secret;
}

export function appPort() {
  const raw = process.env.APP_PORT?.trim() || process.env.PORT?.trim() || "43127";
  const port = Number(raw);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : 43127;
}

export function appInternalUrl() {
  return (process.env.APP_INTERNAL_URL?.trim() || `http://127.0.0.1:${appPort()}`).replace(/\/$/, "");
}

export const SESSION_COOKIE = "tscloud_session";
export const CHUNK_SIZE = 64 * 1024;

const DEFAULT_MAX_UPLOAD_BYTES = 4 * 1024 * 1024 * 1024;

function maxUploadBytes() {
  const raw = process.env.MAX_UPLOAD_BYTES?.trim();
  if (!raw) return DEFAULT_MAX_UPLOAD_BYTES;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) return DEFAULT_MAX_UPLOAD_BYTES;
  return value;
}

export const MAX_UPLOAD_BYTES = maxUploadBytes();
export const MAX_PASSWORD_LENGTH = 200;
export const FOLDER_UNLOCK_IDLE_MINUTES = 5;
export const FOLDER_UNLOCK_IDLE_MS = FOLDER_UNLOCK_IDLE_MINUTES * 60 * 1000;
export const SESSION_TTL_DAYS = 30;
export const SESSION_IDLE_MINUTES = 60;
export const SESSION_IDLE_MS = SESSION_IDLE_MINUTES * 60 * 1000;
export const DEVICE_TTL_DAYS = 90;
