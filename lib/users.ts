import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { migrate } from "./schema";

export type UserRole = "user" | "admin";

export type UserRecord = {
  id: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  disabled: boolean;
};

export type AdminUser = {
  id: string;
  username: string;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
  bytes: number;
  files: number;
  folders: number;
};

function mapUser(row: RowDataPacket): UserRecord {
  return {
    id: row.id as string,
    username: row.username as string,
    passwordHash: row.password_hash as string,
    role: row.role === "admin" ? "admin" : "user",
    disabled: Boolean(row.disabled),
  };
}

export async function findUserByUsername(username: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT id, username, password_hash, role, disabled FROM users WHERE username = ?",
    [username],
  );
  if (!rows[0]) return null;
  return mapUser(rows[0]);
}

export async function findUserById(id: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT id, username, password_hash, role, disabled FROM users WHERE id = ?",
    [id],
  );
  if (!rows[0]) return null;
  return mapUser(rows[0]);
}

export async function usernameTaken(username: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT id FROM users WHERE username = ?", [username]);
  return Boolean(rows[0]);
}

export async function countUsers() {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM users");
  return Number(rows[0]?.n ?? 0);
}

export async function countAdmins() {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0");
  return Number(rows[0]?.n ?? 0);
}

export async function insertUser(id: string, username: string, passwordHash: string, role: UserRole = "user") {
  await migrate();
  await execute("INSERT INTO users (id, username, password_hash, role, disabled, created_at) VALUES (?, ?, ?, ?, 0, NOW())", [
    id,
    username,
    passwordHash,
    role,
  ]);
}

export async function listShareableUsernames(exceptId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT username FROM users WHERE id <> ? AND disabled = 0 ORDER BY username ASC",
    [exceptId],
  );
  return rows.map((row) => row.username as string);
}

export async function listAdminUsers() {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT u.id, u.username, u.role, u.disabled, u.created_at,
            COALESCE(SUM(CASE WHEN n.kind = 'file' THEN n.size ELSE 0 END), 0) AS bytes,
            COALESCE(SUM(CASE WHEN n.kind = 'file' THEN 1 ELSE 0 END), 0) AS files,
            COALESCE(SUM(CASE WHEN n.kind = 'folder' AND n.parent_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS folders
     FROM users u
     LEFT JOIN nodes n ON n.owner_id = u.id
     GROUP BY u.id, u.username, u.role, u.disabled, u.created_at
     ORDER BY u.created_at ASC, u.username ASC`,
  );
  return rows.map((row) => ({
    id: row.id as string,
    username: row.username as string,
    role: row.role === "admin" ? "admin" : "user",
    disabled: Boolean(row.disabled),
    createdAt: new Date(row.created_at).toISOString(),
    bytes: Number(row.bytes),
    files: Number(row.files),
    folders: Number(row.folders),
  })) satisfies AdminUser[];
}

export async function adminOverview() {
  await migrate();
  const users = await query<RowDataPacket[]>(
    "SELECT COUNT(*) AS users, SUM(disabled = 1) AS disabled, SUM(role = 'admin') AS admins FROM users",
  );
  const storage = await query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(CASE WHEN kind = 'file' THEN size ELSE 0 END), 0) AS bytes, SUM(kind = 'file') AS files FROM nodes",
  );
  return {
    users: Number(users[0]?.users ?? 0),
    disabled: Number(users[0]?.disabled ?? 0),
    admins: Number(users[0]?.admins ?? 0),
    bytes: Number(storage[0]?.bytes ?? 0),
    files: Number(storage[0]?.files ?? 0),
  };
}

export async function setUserDisabled(id: string, disabled: boolean) {
  await migrate();
  await execute("UPDATE users SET disabled = ? WHERE id = ?", [disabled ? 1 : 0, id]);
  if (disabled) await execute("DELETE FROM sessions WHERE user_id = ?", [id]);
}

export async function setUserRole(id: string, role: UserRole) {
  await migrate();
  await execute("UPDATE users SET role = ? WHERE id = ?", [role, id]);
}

export async function deleteUserRow(id: string) {
  await migrate();
  await execute("DELETE FROM sessions WHERE user_id = ?", [id]);
  await execute("DELETE FROM devices WHERE user_id = ?", [id]);
  await execute("DELETE FROM activity WHERE owner_id = ?", [id]);
  await execute("DELETE FROM changes WHERE owner_id = ?", [id]);
  await execute("DELETE FROM share_links WHERE owner_id = ?", [id]);
  await execute("DELETE FROM node_grants WHERE owner_id = ? OR grantee_id = ?", [id, id]);
  await execute("DELETE FROM users WHERE id = ?", [id]);
}
