import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { migrate } from "./schema";

export const HISTORY_CONTENT_DAYS_KEY = "history_content_days";
export const DEFAULT_HISTORY_CONTENT_DAYS = 30;
export const MIN_HISTORY_CONTENT_DAYS = 1;
export const MAX_HISTORY_CONTENT_DAYS = 3650;
export const SHARE_LINK_DAYS_KEY = "share_link_days";
export const DEFAULT_SHARE_LINK_DAYS = 0;
export const MIN_SHARE_LINK_DAYS = 0;
export const MAX_SHARE_LINK_DAYS = 3650;
export const ALLOW_REGISTRATION_KEY = "allow_registration";
export const REQUIRE_USER_TOTP_KEY = "require_user_totp";

export function isHistoryContentDays(value: number) {
  return Number.isInteger(value) && value >= MIN_HISTORY_CONTENT_DAYS && value <= MAX_HISTORY_CONTENT_DAYS;
}

export async function historyContentDays() {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT value FROM app_settings WHERE name = ?", [
    HISTORY_CONTENT_DAYS_KEY,
  ]);
  const parsed = Number(rows[0]?.value);
  if (!isHistoryContentDays(parsed)) return DEFAULT_HISTORY_CONTENT_DAYS;
  return parsed;
}

export async function setHistoryContentDays(days: number) {
  if (!isHistoryContentDays(days)) return false;
  await migrate();
  await execute(
    `INSERT INTO app_settings (name, value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [HISTORY_CONTENT_DAYS_KEY, String(days)],
  );
  return true;
}

export function isShareLinkDays(value: number) {
  return Number.isInteger(value) && value >= MIN_SHARE_LINK_DAYS && value <= MAX_SHARE_LINK_DAYS;
}

export async function shareLinkDays() {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT value FROM app_settings WHERE name = ?", [SHARE_LINK_DAYS_KEY]);
  const parsed = Number(rows[0]?.value);
  if (!isShareLinkDays(parsed)) return DEFAULT_SHARE_LINK_DAYS;
  return parsed;
}

export async function setShareLinkDays(days: number) {
  if (!isShareLinkDays(days)) return false;
  await migrate();
  await execute(
    `INSERT INTO app_settings (name, value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [SHARE_LINK_DAYS_KEY, String(days)],
  );
  return true;
}

export async function allowRegistration() {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT value FROM app_settings WHERE name = ?", [ALLOW_REGISTRATION_KEY]);
  return rows[0]?.value === "1";
}

export async function setAllowRegistration(enabled: boolean) {
  await migrate();
  await execute(
    `INSERT INTO app_settings (name, value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [ALLOW_REGISTRATION_KEY, enabled ? "1" : "0"],
  );
}

export async function requireUserTotp() {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT value FROM app_settings WHERE name = ?", [REQUIRE_USER_TOTP_KEY]);
  return rows[0]?.value === "1";
}

export async function setRequireUserTotp(enabled: boolean) {
  await migrate();
  await execute(
    `INSERT INTO app_settings (name, value) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = VALUES(value)`,
    [REQUIRE_USER_TOTP_KEY, enabled ? "1" : "0"],
  );
}
