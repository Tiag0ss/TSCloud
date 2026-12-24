import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { decryptText } from "./crypto";
import { getNode, listChildren, type NodeRow } from "./nodes";
import { migrate } from "./schema";
import { findUserByUsername } from "./users";

export type GrantPermission = "read" | "edit";
export type NodeAccess = "owner" | GrantPermission;

export type GrantView = {
  id: string;
  username: string;
  permission: GrantPermission;
};

export type IncomingGrant = {
  id: string;
  nodeId: string;
  name: string;
  ownerName: string;
  permission: GrantPermission;
  locked: boolean;
  protected: boolean;
};

export async function listOutgoingGrants(nodeId: string, ownerId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT g.id, g.permission, u.username
     FROM node_grants g JOIN users u ON u.id = g.grantee_id
     WHERE g.node_id = ? AND g.owner_id = ?
     ORDER BY u.username ASC`,
    [nodeId, ownerId],
  );
  return rows.map((row) => ({
    id: row.id as string,
    username: row.username as string,
    permission: (row.permission === "edit" ? "edit" : "read") as GrantPermission,
  })) satisfies GrantView[];
}

export async function listIncomingGrants(granteeId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT g.id, g.node_id, g.permission, u.username AS owner_name, n.name_enc, n.password_hash, n.vault_verifier
     FROM node_grants g
     JOIN users u ON u.id = g.owner_id
     JOIN nodes n ON n.id = g.node_id
     WHERE g.grantee_id = ? AND u.disabled = 0
     ORDER BY u.username ASC`,
    [granteeId],
  );
  const grants: IncomingGrant[] = [];
  for (const row of rows) {
    const name = await decryptText(row.name_enc);
    grants.push({
      id: row.id as string,
      nodeId: row.node_id as string,
      name,
      ownerName: row.owner_name as string,
      permission: row.permission === "edit" ? "edit" : "read",
      locked: Boolean(row.password_hash || row.vault_verifier),
      protected: Boolean(row.password_hash || row.vault_verifier),
    });
  }
  return grants;
}

export async function upsertGrant(node: NodeRow, granteeUsername: string, permission: GrantPermission) {
  await migrate();
  if (node.kind !== "folder" && node.kind !== "file") return { error: "not_folder" as const };
  const grantee = await findUserByUsername(granteeUsername);
  if (!grantee || grantee.disabled) return { error: "missing" as const };
  if (grantee.id === node.ownerId) return { error: "self" as const };
  const existing = await query<RowDataPacket[]>(
    "SELECT id FROM node_grants WHERE node_id = ? AND grantee_id = ?",
    [node.id, grantee.id],
  );
  if (existing[0]) {
    await execute("UPDATE node_grants SET permission = ? WHERE id = ?", [permission, existing[0].id]);
    return { id: existing[0].id as string, username: grantee.username, permission };
  }
  const id = randomUUID();
  await execute(
    "INSERT INTO node_grants (id, node_id, owner_id, grantee_id, permission, created_at) VALUES (?, ?, ?, ?, ?, NOW())",
    [id, node.id, node.ownerId, grantee.id, permission],
  );
  return { id, username: grantee.username, permission };
}

export async function deleteGrant(id: string, ownerId: string) {
  await migrate();
  await execute("DELETE FROM node_grants WHERE id = ? AND owner_id = ?", [id, ownerId]);
}

export async function deleteGrantsForNode(nodeId: string) {
  await migrate();
  await execute("DELETE FROM node_grants WHERE node_id = ?", [nodeId]);
}

export async function resolveAccess(userId: string, node: NodeRow): Promise<NodeAccess | null> {
  if (node.ownerId === userId) return "owner";
  await migrate();
  let current: NodeRow | null = node;
  let permission: GrantPermission | null = null;
  while (current) {
    const rows = await query<RowDataPacket[]>(
      "SELECT permission FROM node_grants WHERE node_id = ? AND grantee_id = ?",
      [current.id, userId],
    );
    if (rows[0]) {
      const next = rows[0].permission === "edit" ? "edit" : "read";
      if (next === "edit") return "edit";
      permission = "read";
    }
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  return permission;
}

export async function isGrantRoot(userId: string, nodeId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT id FROM node_grants WHERE node_id = ? AND grantee_id = ?",
    [nodeId, userId],
  );
  return Boolean(rows[0]);
}

export async function listGrantedTrees(granteeId: string) {
  const grants = await listIncomingGrants(granteeId);
  const trees = [];
  for (const grant of grants) {
    const node = await getNode(grant.nodeId);
    if (!node || node.kind !== "folder" || node.trashedAt) continue;
    trees.push({ grant, node });
  }
  return trees;
}

export async function listGrantedFiles(granteeId: string) {
  const grants = await listIncomingGrants(granteeId);
  const files = [];
  for (const grant of grants) {
    const node = await getNode(grant.nodeId);
    if (!node || node.kind !== "file" || node.trashedAt) continue;
    files.push({ grant, node });
  }
  return files;
}

export async function collectGrantedNodes(folder: NodeRow) {
  const out: NodeRow[] = [folder];
  if (folder.kind !== "folder") return out;
  const children = await listChildren(folder.ownerId, folder.id);
  for (const child of children) out.push(...(await collectGrantedNodes(child)));
  return out;
}
