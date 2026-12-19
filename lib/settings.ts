import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { migrate } from "./schema";

export const HISTORY_CONTENT_DAYS_KEY = "history_content_days";
export const DEFAULT_HISTORY_CONTENT_DAYS = 30;
export const MIN_HISTORY_CONTENT_DAYS = 1;
export const MAX_HISTORY_CONTENT_DAYS = 3650;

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
