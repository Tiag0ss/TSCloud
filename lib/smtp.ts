import type { RowDataPacket } from "mysql2";
import { decryptText, encryptText } from "./crypto";
import { execute, query } from "./db";
import { logger } from "./logger";
import { migrate } from "./schema";
import { normalizeEmail } from "./identity";

export type SmtpPublic = {
  host: string;
  port: number;
  user: string;
  from: string;
  fromName: string;
  secure: boolean;
  passwordSet: boolean;
};

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  fromName: string;
  secure: boolean;
};

const KEYS = {
  host: "smtp_host",
  port: "smtp_port",
  user: "smtp_user",
  password: "smtp_password",
  from: "smtp_from",
  fromName: "smtp_from_name",
  secure: "smtp_secure",
} as const;

async function readSettings() {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT name, value FROM app_settings WHERE name IN (?, ?, ?, ?, ?, ?, ?)",
    [KEYS.host, KEYS.port, KEYS.user, KEYS.password, KEYS.from, KEYS.fromName, KEYS.secure],
  );
  const map = new Map(rows.map((row) => [row.name as string, row.value as string]));
  return map;
}

async function writeSetting(name: string, value: string) {
  await execute(
    `INSERT INTO app_settings (name, value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [name, value],
  );
}

export async function smtpPublic(): Promise<SmtpPublic> {
  const map = await readSettings();
  const port = Number(map.get(KEYS.port) ?? "587");
  return {
    host: map.get(KEYS.host) ?? "",
    port: Number.isInteger(port) && port > 0 && port <= 65535 ? port : 587,
    user: map.get(KEYS.user) ?? "",
    from: map.get(KEYS.from) ?? "",
    fromName: map.get(KEYS.fromName) ?? "TSCloud",
    secure: map.get(KEYS.secure) === "1",
    passwordSet: Boolean(map.get(KEYS.password)),
  };
}

export async function smtpConfig(): Promise<SmtpConfig | null> {
  const map = await readSettings();
  const host = map.get(KEYS.host)?.trim() ?? "";
  const user = map.get(KEYS.user)?.trim() ?? "";
  const from = normalizeEmail(map.get(KEYS.from) ?? "");
  const encrypted = map.get(KEYS.password) ?? "";
  const port = Number(map.get(KEYS.port) ?? "587");
  if (!host || !user || !from || !encrypted || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  try {
    return {
      host,
      port,
      user,
      pass: await decryptText(encrypted),
      from,
      fromName: map.get(KEYS.fromName)?.trim() || "TSCloud",
      secure: map.get(KEYS.secure) === "1" || port === 465,
    };
  } catch (error) {
    logger.error("smtp password decrypt failed", { error: error instanceof Error ? error.message : "unknown" });
    return null;
  }
}

export function isSmtpInput(value: {
  host: string;
  port: number;
  user: string;
  from: string;
  fromName: string;
}) {
  if (!value.host || value.host.length > 255) return false;
  if (!Number.isInteger(value.port) || value.port < 1 || value.port > 65535) return false;
  if (!value.user || value.user.length > 255) return false;
  if (!normalizeEmail(value.from)) return false;
  if (value.fromName.length > 120) return false;
  return true;
}

export async function saveSmtp(input: {
  host: string;
  port: number;
  user: string;
  password?: string;
  from: string;
  fromName: string;
  secure: boolean;
}) {
  await migrate();
  await writeSetting(KEYS.host, input.host.trim());
  await writeSetting(KEYS.port, String(input.port));
  await writeSetting(KEYS.user, input.user.trim());
  await writeSetting(KEYS.from, normalizeEmail(input.from) ?? "");
  await writeSetting(KEYS.fromName, input.fromName.trim() || "TSCloud");
  await writeSetting(KEYS.secure, input.secure ? "1" : "0");
  if (input.password) await writeSetting(KEYS.password, await encryptText(input.password));
}
