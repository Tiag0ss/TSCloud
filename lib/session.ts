import { randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2";
import { SESSION_COOKIE } from "./config";
import { sha256Hex } from "./crypto";
import { execute, query } from "./db";
import { migrate } from "./schema";

export type AuthUser = { id: string; username: string; sessionId: string; role: "user" | "admin" };

export function newToken() {
  return randomBytes(32).toString("hex");
}

export async function createSession(userId: string) {
  await migrate();
  const id = randomUUID();
  const token = newToken();
  await execute(
    "INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))",
    [id, userId, sha256Hex(token)],
  );
  return { id, token };
}

export async function userFromToken(token: string | undefined | null): Promise<AuthUser | null> {
  if (!token) return null;
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT s.id AS session_id, u.id, u.username, u.role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.disabled = 0`,
    [sha256Hex(token)],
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
     WHERE d.token_hash = ? AND u.disabled = 0`,
    [sha256Hex(token)],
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

export async function destroySession(token: string | undefined) {
  if (!token) return;
  const user = await userFromToken(token);
  if (user) await execute("DELETE FROM folder_unlocks WHERE session_id = ?", [user.sessionId]);
  await execute("DELETE FROM sessions WHERE token_hash = ?", [sha256Hex(token)]);
}
