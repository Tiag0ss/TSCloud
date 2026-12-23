import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { looksLikeEmail, normalizeEmail } from "./identity";
import { deleteOauthForUser } from "./oauth";
import { migrate } from "./schema";
import { deleteTwoFactorForUser } from "./twoFactor";

export type UserRole = "user" | "admin";

export type UserRecord = {
  id: string;
  username: string;
  email: string | null;
  passwordHash: string;
  role: UserRole;
  disabled: boolean;
  quotaBytes: number | null;
  totpEnabled: boolean;
};

export type AdminUser = {
  id: string;
  username: string;
  email: string | null;
  role: UserRole;
  disabled: boolean;
  createdAt: string;
  bytes: number;
  files: number;
  folders: number;
  quotaBytes: number | null;
  totpEnabled: boolean;
};

const USER_COLUMNS = "id, username, email, password_hash, role, disabled, quota_bytes, totp_enabled";

function mapUser(row: RowDataPacket): UserRecord {
  return {
    id: row.id as string,
    username: row.username as string,
    email: typeof row.email === "string" && row.email ? row.email : null,
    passwordHash: row.password_hash as string,
    role: row.role === "admin" ? "admin" : "user",
    disabled: Boolean(row.disabled),
    quotaBytes: row.quota_bytes === null || row.quota_bytes === undefined ? null : Number(row.quota_bytes),
    totpEnabled: Boolean(row.totp_enabled),
  };
}

export async function findUserByUsername(username: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(`SELECT ${USER_COLUMNS} FROM users WHERE username = ?`, [username]);
  if (!rows[0]) return null;
  return mapUser(rows[0]);
}

export async function findUserByEmail(email: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`, [email]);
  if (!rows[0]) return null;
  return mapUser(rows[0]);
}

export async function findUserByLogin(identifier: string) {
  const trimmed = identifier.trim();
  if (looksLikeEmail(trimmed)) {
    const email = normalizeEmail(trimmed);
    return email ? findUserByEmail(email) : null;
  }
  return findUserByUsername(trimmed);
}

export async function findUserById(id: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, [id]);
  if (!rows[0]) return null;
  return mapUser(rows[0]);
}

export async function usernameTaken(username: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT id FROM users WHERE username = ?", [username]);
  return Boolean(rows[0]);
}

export async function emailTaken(email: string, exceptId?: string) {
  await migrate();
  const rows = exceptId
    ? await query<RowDataPacket[]>("SELECT id FROM users WHERE email = ? AND id <> ?", [email, exceptId])
    : await query<RowDataPacket[]>("SELECT id FROM users WHERE email = ?", [email]);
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

export async function insertUser(
  id: string,
  username: string,
  email: string,
  passwordHash: string,
  role: UserRole = "user",
) {
  await migrate();
  await execute(
    "INSERT INTO users (id, username, email, password_hash, role, disabled, created_at) VALUES (?, ?, ?, ?, ?, 0, NOW())",
    [id, username, email, passwordHash, role],
  );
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
    `SELECT u.id, u.username, u.email, u.role, u.disabled, u.quota_bytes, u.totp_enabled, u.created_at,
            COALESCE(SUM(CASE WHEN n.kind = 'file' THEN n.size ELSE 0 END), 0) AS bytes,
            COALESCE(SUM(CASE WHEN n.kind = 'file' THEN 1 ELSE 0 END), 0) AS files,
            COALESCE(SUM(CASE WHEN n.kind = 'folder' AND n.parent_id IS NOT NULL THEN 1 ELSE 0 END), 0) AS folders
     FROM users u
     LEFT JOIN nodes n ON n.owner_id = u.id
     GROUP BY u.id, u.username, u.email, u.role, u.disabled, u.quota_bytes, u.totp_enabled, u.created_at
     ORDER BY u.created_at ASC, u.username ASC`,
  );
  return rows.map((row) => ({
    id: row.id as string,
    username: row.username as string,
    email: typeof row.email === "string" && row.email ? row.email : null,
    role: row.role === "admin" ? "admin" : "user",
    disabled: Boolean(row.disabled),
    createdAt: new Date(row.created_at).toISOString(),
    bytes: Number(row.bytes),
    files: Number(row.files),
    folders: Number(row.folders),
    quotaBytes: row.quota_bytes === null || row.quota_bytes === undefined ? null : Number(row.quota_bytes),
    totpEnabled: Boolean(row.totp_enabled),
  })) satisfies AdminUser[];
}

export async function userQuotaBytes(userId: string) {
  const user = await findUserById(userId);
  return user?.quotaBytes ?? null;
}

export async function setUserQuota(id: string, quotaBytes: number | null) {
  await migrate();
  await execute("UPDATE users SET quota_bytes = ? WHERE id = ?", [quotaBytes, id]);
}

export async function setUserDisabled(id: string, disabled: boolean) {
  await migrate();
  await execute("UPDATE users SET disabled = ? WHERE id = ?", [disabled ? 1 : 0, id]);
  if (disabled) {
    await execute("DELETE FROM folder_unlocks WHERE session_id IN (SELECT id FROM sessions WHERE user_id = ?)", [id]);
    await execute("DELETE FROM sessions WHERE user_id = ?", [id]);
    await execute("DELETE FROM device_unlocks WHERE device_id IN (SELECT id FROM devices WHERE user_id = ?)", [id]);
    await execute("DELETE FROM devices WHERE user_id = ?", [id]);
    await execute("DELETE FROM login_challenges WHERE user_id = ?", [id]);
    await deleteOauthForUser(id);
  } else {
    await execute("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", [id]);
  }
}

const LOCKOUT_FAILURES = 10;
const LOCKOUT_MINUTES = 15;

export async function isUserLocked(userId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT locked_until FROM users WHERE id = ? AND locked_until IS NOT NULL AND locked_until > NOW()",
    [userId],
  );
  return Boolean(rows[0]);
}

export async function noteLoginFailure(userId: string) {
  await migrate();
  await execute(
    `UPDATE users
     SET failed_logins = failed_logins + 1,
         locked_until = CASE
           WHEN failed_logins + 1 >= ? THEN DATE_ADD(NOW(), INTERVAL ? MINUTE)
           ELSE locked_until
         END
     WHERE id = ?`,
    [LOCKOUT_FAILURES, LOCKOUT_MINUTES, userId],
  );
}

export async function clearLoginFailures(userId: string) {
  await migrate();
  await execute("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", [userId]);
}

export async function setUserRole(id: string, role: UserRole) {
  await migrate();
  await execute("UPDATE users SET role = ? WHERE id = ?", [role, id]);
}

export async function setUserEmail(id: string, email: string) {
  await migrate();
  await execute("UPDATE users SET email = ? WHERE id = ?", [email, id]);
}

export async function userStorageBytes(userId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(CASE WHEN kind = 'file' THEN size ELSE 0 END), 0) AS bytes FROM nodes WHERE owner_id = ?",
    [userId],
  );
  return Number(rows[0]?.bytes ?? 0);
}

export async function updatePasswordHash(id: string, passwordHash: string) {
  await migrate();
  await execute("UPDATE users SET password_hash = ? WHERE id = ?", [passwordHash, id]);
}

export async function setUserPassword(id: string, passwordHash: string, keepSessionId?: string) {
  await migrate();
  await execute(
    "UPDATE users SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?",
    [passwordHash, id],
  );
  if (keepSessionId) {
    await execute(
      "DELETE FROM folder_unlocks WHERE session_id IN (SELECT id FROM sessions WHERE user_id = ? AND id <> ?)",
      [id, keepSessionId],
    );
    await execute("DELETE FROM sessions WHERE user_id = ? AND id <> ?", [id, keepSessionId]);
  } else {
    await execute("DELETE FROM folder_unlocks WHERE session_id IN (SELECT id FROM sessions WHERE user_id = ?)", [id]);
    await execute("DELETE FROM sessions WHERE user_id = ?", [id]);
  }
  await execute("DELETE FROM device_unlocks WHERE device_id IN (SELECT id FROM devices WHERE user_id = ?)", [id]);
  await execute("DELETE FROM devices WHERE user_id = ?", [id]);
  await execute("DELETE FROM password_resets WHERE user_id = ?", [id]);
  await execute("DELETE FROM login_challenges WHERE user_id = ?", [id]);
  await deleteOauthForUser(id);
}

export async function deleteUserRow(id: string) {
  await migrate();
  await execute("DELETE FROM sessions WHERE user_id = ?", [id]);
  await execute("DELETE FROM device_unlocks WHERE device_id IN (SELECT id FROM devices WHERE user_id = ?)", [id]);
  await execute("DELETE FROM devices WHERE user_id = ?", [id]);
  await execute("DELETE FROM activity WHERE owner_id = ?", [id]);
  await execute("DELETE FROM changes WHERE owner_id = ?", [id]);
  await execute("DELETE FROM share_links WHERE owner_id = ?", [id]);
  await execute("DELETE FROM node_grants WHERE owner_id = ? OR grantee_id = ?", [id, id]);
  await execute("DELETE FROM password_resets WHERE user_id = ?", [id]);
  await deleteTwoFactorForUser(id);
  await deleteOauthForUser(id);
  await execute("DELETE FROM users WHERE id = ?", [id]);
}
