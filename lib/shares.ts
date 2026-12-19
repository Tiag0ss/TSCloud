import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { migrate } from "./schema";

export type ShareRecord = {
  token: string;
  nodeId: string;
  ownerId: string;
  permission: "read" | "edit";
  passwordHash: string | null;
};

function mapShare(row: RowDataPacket): ShareRecord {
  return {
    token: row.token,
    nodeId: row.node_id,
    ownerId: row.owner_id,
    permission: row.permission,
    passwordHash: row.password_hash,
  };
}

export async function listShares(nodeId: string, ownerId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT token, permission, password_hash IS NOT NULL AS has_password FROM share_links WHERE node_id = ? AND owner_id = ?",
    [nodeId, ownerId],
  );
  return rows.map((row) => ({
    token: row.token as string,
    permission: row.permission as "read" | "edit",
    hasPassword: Boolean(row.has_password),
  }));
}

export async function insertShare(share: ShareRecord) {
  await migrate();
  await execute(
    "INSERT INTO share_links (token, node_id, owner_id, permission, password_hash, created_at) VALUES (?, ?, ?, ?, ?, NOW())",
    [share.token, share.nodeId, share.ownerId, share.permission, share.passwordHash],
  );
}

export async function deleteShare(token: string, ownerId: string) {
  await migrate();
  await execute("DELETE FROM share_links WHERE token = ? AND owner_id = ?", [token, ownerId]);
}

export async function findShare(token: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT * FROM share_links WHERE token = ?", [token]);
  if (!rows[0]) return null;
  return mapShare(rows[0]);
}
