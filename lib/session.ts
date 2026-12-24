import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2";
import { SESSION_COOKIE, SESSION_IDLE_MINUTES, SESSION_TTL_DAYS } from "./config";
import { sha256Hex } from "./crypto";
import { execute, query } from "./db";
import { migrate } from "./schema";

export type AuthUser = { id: string; username: string; sessionId: string; role: "user" | "admin" };

export type SessionRow = {
  id: string;
  createdAt: string | null;
  expiresAt: string;
  userAgent: string | null;
  ip: string | null;
  current: boolean;
};

export function newToken() {
  return randomBytes(32).toString("hex");
}

export async function createSession(
  userId: string,
  meta?: { userAgent?: string | null; ip?: string | null },
) {
  await migrate();
  const id = randomUUID();
  const token = newToken();
  await execute(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, last_seen_at, user_agent, ip)
     VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY), NOW(), NOW(), ?, ?)`,
    [id, userId, sha256Hex(token), SESSION_TTL_DAYS, (meta?.userAgent || "").slice(0, 255) || null, (meta?.ip || "").slice(0, 64) || null],
  );
  return { id, token };
}

export async function userFromToken(token: string | undefined | null): Promise<AuthUser | null> {
  if (!token) return null;
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT s.id AS session_id, u.id, u.username, u.role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.disabled = 0
       AND s.last_seen_at IS NOT NULL
       AND s.last_seen_at > DATE_SUB(NOW(), INTERVAL ? MINUTE)`,
    [sha256Hex(token), SESSION_IDLE_MINUTES],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id as string,
    username: row.username as string,
    sessionId: row.session_id as string,
    role: row.role === "admin" ? "admin" : "user",
  };
}

export async function currentUser(request?: Request): Promise<AuthUser | null> {
  if (request) {
    const header = request.headers.get("authorization");
    if (header?.startsWith("Bearer ")) {
      const device = await deviceFromToken(header.slice(7).trim());
      if (device) return device;
    }
    const cookie = request.headers.get("cookie") ?? "";
    const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
    return userFromToken(match?.[1]);
  }
  const jar = await cookies();
  return userFromToken(jar.get(SESSION_COOKIE)?.value);
}

export async function deviceFromToken(token: string): Promise<AuthUser | null> {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT d.id AS session_id, u.id, u.username, u.role
     FROM devices d JOIN users u ON u.id = d.user_id
     WHERE d.token_hash = ? AND u.disabled = 0
       AND d.expires_at IS NOT NULL AND d.expires_at > NOW()`,
    [sha256Hex(token)],
  );
  const row = rows[0];
  if (!row) return null;
  await execute("UPDATE devices SET last_seen_at = NOW() WHERE id = ?", [row.session_id]);
  return {
    id: row.id as string,
    username: row.username as string,
    sessionId: row.session_id as string,
    role: row.role === "admin" ? "admin" : "user",
  };
}

export async function touchSession(sessionId: string) {
  await migrate();
  await execute(
    `UPDATE sessions
     SET last_seen_at = NOW()
     WHERE id = ? AND expires_at > NOW()
       AND last_seen_at IS NOT NULL
       AND last_seen_at > DATE_SUB(NOW(), INTERVAL ? MINUTE)
       AND last_seen_at < DATE_SUB(NOW(), INTERVAL 30 SECOND)`,
    [sessionId, SESSION_IDLE_MINUTES],
  );
}

export async function destroySession(token: string | undefined) {
  if (!token) return;
  const user = await userFromToken(token);
  if (user) await execute("DELETE FROM folder_unlocks WHERE session_id = ?", [user.sessionId]);
  await execute("DELETE FROM sessions WHERE token_hash = ?", [sha256Hex(token)]);
}

export async function listUserSessions(userId: string, currentSessionId?: string): Promise<SessionRow[]> {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT id, created_at, expires_at, user_agent, ip
     FROM sessions
     WHERE user_id = ? AND expires_at > NOW()
       AND last_seen_at IS NOT NULL
       AND last_seen_at > DATE_SUB(NOW(), INTERVAL ? MINUTE)
     ORDER BY created_at DESC`,
    [userId, SESSION_IDLE_MINUTES],
  );
  return rows.map((row) => ({
    id: row.id as string,
    createdAt: row.created_at ? new Date(row.created_at as string | Date).toISOString() : null,
    expiresAt: new Date(row.expires_at as string | Date).toISOString(),
    userAgent: typeof row.user_agent === "string" ? row.user_agent : null,
    ip: typeof row.ip === "string" ? row.ip : null,
    current: Boolean(currentSessionId && row.id === currentSessionId),
  }));
}

export async function revokeUserSession(userId: string, sessionId: string) {
  await migrate();
  await execute("DELETE FROM folder_unlocks WHERE session_id = ?", [sessionId]);
  const result = await execute("DELETE FROM sessions WHERE id = ? AND user_id = ?", [sessionId, userId]);
  return result.affectedRows > 0;
}
