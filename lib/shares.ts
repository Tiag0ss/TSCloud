import type { RowDataPacket } from "mysql2";
import { sha256Hex } from "./crypto";
import { execute, query } from "./db";
import { migrate } from "./schema";

export type ShareRecord = {
  token: string;
  nodeId: string;
  ownerId: string;
  permission: "read" | "edit";
  passwordHash: string | null;
  expiresAt: string | null;
};

function shareKey(token: string) {
  return sha256Hex(token);
}

function mapShare(row: RowDataPacket): ShareRecord {
  return {
    token: row.token,
    nodeId: row.node_id,
    ownerId: row.owner_id,
    permission: row.permission,
    passwordHash: row.password_hash,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
  };
}

export async function listShares(nodeId: string, ownerId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT permission, password_hash IS NOT NULL AS has_password, expires_at FROM share_links WHERE node_id = ? AND owner_id = ?",
    [nodeId, ownerId],
  );
  return rows.map((row) => ({
    permission: row.permission as "read" | "edit",
    hasPassword: Boolean(row.has_password),
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
  }));
}

export async function insertShare(share: ShareRecord) {
  await migrate();
  await execute(
    "INSERT INTO share_links (token, node_id, owner_id, permission, password_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())",
    [shareKey(share.token), share.nodeId, share.ownerId, share.permission, share.passwordHash, share.expiresAt ? new Date(share.expiresAt) : null],
  );
}

export async function deleteShare(token: string, ownerId: string) {
  await migrate();
  await execute("DELETE FROM share_links WHERE token = ? AND owner_id = ?", [shareKey(token), ownerId]);
}

export async function findShareRecord(token: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT * FROM share_links WHERE token = ?", [shareKey(token)]);
  if (!rows[0]) return null;
  return mapShare(rows[0]);
}

export function shareExpired(share: ShareRecord) {
  return Boolean(share.expiresAt && new Date(share.expiresAt).getTime() <= Date.now());
}

export async function findShare(token: string) {
  const share = await findShareRecord(token);
  if (!share || shareExpired(share)) return null;
  return share;
}
