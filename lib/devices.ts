import type { RowDataPacket } from "mysql2";
import { DEVICE_TTL_DAYS } from "./config";
import { execute, query } from "./db";
import { migrate } from "./schema";

export type DeviceRow = {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string;
  ip: string | null;
};

export async function insertDevice(
  id: string,
  userId: string,
  name: string,
  tokenHash: string,
  meta?: { ip?: string | null },
) {
  await migrate();
  await execute(
    `INSERT INTO devices (id, user_id, name, token_hash, cursor_id, created_at, last_seen_at, expires_at, ip)
     VALUES (?, ?, ?, ?, 0, NOW(), NOW(), DATE_ADD(NOW(), INTERVAL ? DAY), ?)`,
    [id, userId, name, tokenHash, DEVICE_TTL_DAYS, (meta?.ip || "").slice(0, 64) || null],
  );
}

export async function updateDeviceCursor(deviceId: string, cursor: number) {
  await migrate();
  await execute("UPDATE devices SET cursor_id = ?, last_seen_at = NOW() WHERE id = ?", [cursor, deviceId]);
}

export async function listUserDevices(userId: string): Promise<DeviceRow[]> {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT id, name, created_at, last_seen_at, expires_at, ip
     FROM devices
     WHERE user_id = ? AND expires_at IS NOT NULL AND expires_at > NOW()
     ORDER BY COALESCE(last_seen_at, created_at) DESC`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.id as string,
    name: row.name as string,
    createdAt: new Date(row.created_at as string | Date).toISOString(),
    lastSeenAt: row.last_seen_at ? new Date(row.last_seen_at as string | Date).toISOString() : null,
    expiresAt: new Date(row.expires_at as string | Date).toISOString(),
    ip: typeof row.ip === "string" ? row.ip : null,
  }));
}

export async function revokeUserDevice(userId: string, deviceId: string) {
  await migrate();
  await execute("DELETE FROM device_unlocks WHERE device_id = ?", [deviceId]);
  const result = await execute("DELETE FROM devices WHERE id = ? AND user_id = ?", [deviceId, userId]);
  return result.affectedRows > 0;
}
