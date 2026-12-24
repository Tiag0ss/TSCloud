import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { resolveAccess } from "./grants";
import { fillFolderSizes } from "./folderSize";
import { ancestorLocked, getNode, toPublic } from "./nodes";
import { migrate } from "./schema";
import { findUserById } from "./users";
import { inVault } from "./vault";

export async function listFavorites(userId: string, sessionId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT node_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC",
    [userId],
  );
  const items = [];
  for (const row of rows) {
    const node = await getNode(String(row.node_id));
    if (!node || node.trashedAt) {
      await execute("DELETE FROM favorites WHERE user_id = ? AND node_id = ?", [userId, row.node_id]);
      continue;
    }
    const access = await resolveAccess(userId, node);
    if (!access) {
      await execute("DELETE FROM favorites WHERE user_id = ? AND node_id = ?", [userId, node.id]);
      continue;
    }
    const lockedFolder = await ancestorLocked(sessionId, node);
    if (lockedFolder && lockedFolder.id !== node.id) continue;
    const owner = node.ownerId === userId ? null : await findUserById(node.ownerId);
    items.push({
      ...toPublic(node, Boolean(lockedFolder && lockedFolder.id === node.id)),
      access,
      shared: access !== "owner",
      ownerName: owner?.username ?? null,
      favorite: true,
      inVault: await inVault(node),
    });
  }
  items.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    return a.name.localeCompare(b.name, "pt");
  });
  await fillFolderSizes(sessionId, items);
  return items;
}

export async function addFavorite(userId: string, nodeId: string) {
  await migrate();
  await execute(
    `INSERT INTO favorites (user_id, node_id, created_at) VALUES (?, ?, NOW())
     ON DUPLICATE KEY UPDATE created_at = created_at`,
    [userId, nodeId],
  );
}

export async function removeFavorite(userId: string, nodeId: string) {
  await migrate();
  await execute("DELETE FROM favorites WHERE user_id = ? AND node_id = ?", [userId, nodeId]);
}
