import type { RowDataPacket } from "mysql2";
import { appInternalUrl as envAppInternalUrl, onlyOfficeInternalUrl as envInternalUrl, onlyOfficeJwtSecret as envJwtSecret, onlyOfficeUrl as envUrl } from "./config";
import { decryptText, encryptText } from "./crypto";
import { execute, query } from "./db";
import { errorMessage, logger } from "./logger";
import { migrate } from "./schema";

export type OfficePublic = {
  url: string;
  internalUrl: string;
  appInternalUrl: string;
  jwtSecretSet: boolean;
};

export type OfficeRuntime = {
  url: string;
  internalUrl: string;
  appInternalUrl: string;
  jwtSecret: string;
};

const KEYS = {
  url: "onlyoffice_url",
  internalUrl: "onlyoffice_internal_url",
  appInternalUrl: "app_internal_url",
  jwtSecret: "onlyoffice_jwt_secret",
} as const;

async function readSettings() {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT name, value FROM app_settings WHERE name IN (?, ?, ?, ?)",
    [KEYS.url, KEYS.internalUrl, KEYS.appInternalUrl, KEYS.jwtSecret],
  );
  return new Map(rows.map((row) => [row.name as string, row.value as string]));
}

async function writeSetting(name: string, value: string) {
  await execute(
    `INSERT INTO app_settings (name, value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [name, value],
  );
}

function stripSlash(value: string) {
  return value.replace(/\/$/, "");
}

function envJwt() {
  try {
    return envJwtSecret();
  } catch {
    return "";
  }
}

export function isOfficeUrl(value: string) {
  if (!value || value.length > 500) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function officePublic(): Promise<OfficePublic> {
  const map = await readSettings();
  return {
    url: stripSlash(map.get(KEYS.url)?.trim() || envUrl()),
    internalUrl: stripSlash(map.get(KEYS.internalUrl)?.trim() || envInternalUrl()),
    appInternalUrl: stripSlash(map.get(KEYS.appInternalUrl)?.trim() || envAppInternalUrl()),
    jwtSecretSet: Boolean(map.get(KEYS.jwtSecret)) || Boolean(envJwt()),
  };
}

export async function officeRuntime(): Promise<OfficeRuntime | null> {
  const map = await readSettings();
  const encrypted = map.get(KEYS.jwtSecret) ?? "";
  let jwtSecret = "";
  if (encrypted) {
    try {
      jwtSecret = await decryptText(encrypted);
    } catch (error) {
      logger.error("onlyoffice jwt decrypt failed", { error: errorMessage(error) });
      return null;
    }
  } else {
    jwtSecret = envJwt();
  }
  if (jwtSecret.length < 16) return null;
  return {
    url: stripSlash(map.get(KEYS.url)?.trim() || envUrl()),
    internalUrl: stripSlash(map.get(KEYS.internalUrl)?.trim() || envInternalUrl()),
    appInternalUrl: stripSlash(map.get(KEYS.appInternalUrl)?.trim() || envAppInternalUrl()),
    jwtSecret,
  };
}

export function isOfficeInput(value: { url: string; internalUrl: string; appInternalUrl: string }) {
  return isOfficeUrl(value.url) && isOfficeUrl(value.internalUrl) && isOfficeUrl(value.appInternalUrl);
}

export async function saveOffice(input: {
  url: string;
  internalUrl: string;
  appInternalUrl: string;
  jwtSecret?: string;
}) {
  await migrate();
  await writeSetting(KEYS.url, stripSlash(input.url.trim()));
  await writeSetting(KEYS.internalUrl, stripSlash(input.internalUrl.trim()));
  await writeSetting(KEYS.appInternalUrl, stripSlash(input.appInternalUrl.trim()));
  if (input.jwtSecret) await writeSetting(KEYS.jwtSecret, await encryptText(input.jwtSecret));
}
