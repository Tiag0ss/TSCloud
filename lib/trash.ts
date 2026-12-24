import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import {
  deleteNode,
  ensureRoot,
  findChild,
  getNode,
  isDriveRoot,
  listChildren,
  noteDelete,
  recordChange,
  renameNode,
  toPublic,
  type NodeRow,
} from "./nodes";
import { nameHash } from "./crypto";
import { migrate } from "./schema";
import { fillFolderSizes } from "./folderSize";

async function collectLiveTree(node: NodeRow): Promise<NodeRow[]> {
  const out = [node];
  if (node.kind === "folder") {
    const children = await listChildren(node.ownerId, node.id, true);
    for (const child of children) {
      if (!child.trashedAt) out.push(...(await collectLiveTree(child)));
    }
  }
  return out;
}

async function uniqueName(ownerId: string, parentId: string | null, name: string) {
  if (!(await findChild(ownerId, parentId, name))) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let index = 2;
  let next = `${stem} (${index})${ext}`;
  while (await findChild(ownerId, parentId, next)) {
    index += 1;
    next = `${stem} (${index})${ext}`;
  }
  return next;
}

export async function trashNode(node: NodeRow) {
  if (isDriveRoot(node) || node.trashedAt) return;
  await migrate();
  await noteDelete(node);
  const tree = await collectLiveTree(node);
  for (const item of tree) {
    await execute("UPDATE nodes SET trashed_at = NOW(), updated_at = NOW() WHERE id = ?", [item.id]);
    await recordChange(item.ownerId, item.id, "delete");
  }
  await execute("UPDATE nodes SET name_hash = ? WHERE id = ?", [await nameHash(null, `trash:${node.id}`), node.id]);
}

export async function listTrash(ownerId: string, sessionId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT n.* FROM nodes n
     LEFT JOIN nodes p ON p.id = n.parent_id
     WHERE n.owner_id = ? AND n.trashed_at IS NOT NULL AND (n.parent_id IS NULL OR p.trashed_at IS NULL)
     ORDER BY n.trashed_at DESC`,
    [ownerId],
  );
  const items = [];
  for (const row of rows) {
    const node = await getNode(String(row.id));
    if (!node || isDriveRoot(node)) continue;
    items.push({ ...toPublic(node, false), access: "owner" as const, shared: false, ownerName: null });
  }
  await fillFolderSizes(sessionId, items);
  return items;
}

export async function restoreNode(node: NodeRow, sealedHash?: string) {
  if (!node.trashedAt || isDriveRoot(node)) return null;
  await migrate();
  const root = await ensureRoot(node.ownerId);
  let parentId = node.parentId;
  if (parentId) {
    const parent = await getNode(parentId);
    if (!parent || parent.trashedAt) parentId = node.kind === "folder" ? null : root.id;
  } else if (node.kind === "file") {
    parentId = root.id;
  }
  if (node.nameSealed) {
    if (!sealedHash || !/^[0-9a-f]{64}$/.test(sealedHash)) return null;
    const { findChildByHash } = await import("./nodes");
    if (await findChildByHash(node.ownerId, parentId, sealedHash)) return null;
    await execute("UPDATE nodes SET parent_id = ?, name_hash = ?, trashed_at = NULL, updated_at = NOW() WHERE id = ?", [
      parentId,
      sealedHash,
      node.id,
    ]);
  } else {
    const name = await uniqueName(node.ownerId, parentId, node.name);
    if (name !== node.name) await renameNode(node, name);
    await execute("UPDATE nodes SET parent_id = ?, name_hash = ?, trashed_at = NULL, updated_at = NOW() WHERE id = ?", [
      parentId,
      await nameHash(parentId, name),
      node.id,
    ]);
  }
  const tree = await listChildren(node.ownerId, node.id, true);
  const stack = [...tree];
  while (stack.length > 0) {
    const child = stack.pop()!;
    await execute("UPDATE nodes SET trashed_at = NULL, updated_at = NOW() WHERE id = ?", [child.id]);
    await recordChange(child.ownerId, child.id, "upsert");
    if (child.kind === "folder") stack.push(...(await listChildren(child.ownerId, child.id, true)));
  }
  await recordChange(node.ownerId, node.id, "upsert");
  return getNode(node.id);
}

export async function purgeTrashNode(node: NodeRow) {
  if (!node.trashedAt) return;
  await deleteNode(node);
}

export async function emptyTrash(ownerId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT n.id FROM nodes n
     LEFT JOIN nodes p ON p.id = n.parent_id
     WHERE n.owner_id = ? AND n.trashed_at IS NOT NULL AND (n.parent_id IS NULL OR p.trashed_at IS NULL)`,
    [ownerId],
  );
  for (const row of rows) {
    const node = await getNode(String(row.id));
    if (node) await deleteNode(node);
  }
}
