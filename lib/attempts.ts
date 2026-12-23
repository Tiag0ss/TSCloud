import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { trustProxy } from "./proxy";
import { migrate } from "./schema";

const LIMIT = 8;

export function clientAddress(request: Request) {
  if (trustProxy()) {
    const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded.slice(0, 64);
    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp.slice(0, 64);
  }
  return "local";
}

export async function tooManyAttempts(key: string, limit = LIMIT) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT hits, reset_at FROM auth_attempts WHERE attempt_key = ?",
    [key.slice(0, 255)],
  );
  const row = rows[0];
  if (!row) return false;
  if (new Date(row.reset_at as string | Date).getTime() <= Date.now()) return false;
  return Number(row.hits) >= limit;
}

export async function noteFailure(key: string) {
  await migrate();
  const trimmed = key.slice(0, 255);
  const rows = await query<RowDataPacket[]>(
    "SELECT hits, reset_at FROM auth_attempts WHERE attempt_key = ?",
    [trimmed],
  );
  const row = rows[0];
  const expired = !row || new Date(row.reset_at as string | Date).getTime() <= Date.now();
  if (expired) {
    await execute(
      `INSERT INTO auth_attempts (attempt_key, hits, reset_at) VALUES (?, 1, DATE_ADD(NOW(), INTERVAL 15 MINUTE))
       ON DUPLICATE KEY UPDATE hits = 1, reset_at = DATE_ADD(NOW(), INTERVAL 15 MINUTE)`,
      [trimmed],
    );
    return;
  }
  await execute("UPDATE auth_attempts SET hits = hits + 1 WHERE attempt_key = ?", [trimmed]);
}

export async function clearFailures(key: string) {
  await migrate();
  await execute("DELETE FROM auth_attempts WHERE attempt_key = ?", [key.slice(0, 255)]);
}
