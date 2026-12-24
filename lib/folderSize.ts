import type { RowDataPacket } from "mysql2";
import { query } from "./db";
import { migrate } from "./schema";

type SizeNode = {
  id: string;
  parentId: string | null;
  kind: "folder" | "file";
  size: number;
    passwordHash: string | null;
    vaultVerifier: string | null;
};

function marks(count: number) {
  return Array.from({ length: count }, () => "?").join(",");
}

async function unlockedFolders(sessionId: string) {
  const ids = new Set<string>();
  const rows = await query<RowDataPacket[]>(
    "SELECT folder_id FROM folder_unlocks WHERE session_id = ? AND expires_at > NOW()",
    [sessionId],
  );
  for (const row of rows) ids.add(String(row.folder_id));
  const deviceRows = await query<RowDataPacket[]>(
    `SELECT d.folder_id, d.password_hash AS stored_hash, COALESCE(n.vault_verifier, n.password_hash) AS folder_hash
     FROM device_unlocks d
     JOIN nodes n ON n.id = d.folder_id
     WHERE d.device_id = ?`,
    [sessionId],
  );
  for (const row of deviceRows) {
    if (row.folder_hash && row.stored_hash === row.folder_hash) ids.add(String(row.folder_id));
  }
  return ids;
}

async function ownerIdsFor(folderIds: string[]) {
  const rows = await query<RowDataPacket[]>(
    `SELECT DISTINCT owner_id FROM nodes WHERE id IN (${marks(folderIds.length)})`,
    folderIds,
  );
  return rows.map((row) => String(row.owner_id));
}

async function sizeIndex(ownerIds: string[]) {
  const rows = await query<RowDataPacket[]>(
    `SELECT id, parent_id, kind, size, password_hash, vault_verifier FROM nodes WHERE trashed_at IS NULL AND owner_id IN (${marks(ownerIds.length)})`,
    ownerIds,
  );
  return rows.map((row) => ({
    id: String(row.id),
    parentId: row.parent_id ? String(row.parent_id) : null,
    kind: row.kind === "folder" ? "folder" : "file",
    size: Number(row.size),
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    vaultVerifier: row.vault_verifier ? String(row.vault_verifier) : null,
  })) satisfies SizeNode[];
}

function folderSizes(nodes: SizeNode[], unlocked: Set<string>) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map<string, SizeNode[]>();
  for (const node of nodes) {
    if (!node.parentId) continue;
    const list = children.get(node.parentId) ?? [];
    list.push(node);
    children.set(node.parentId, list);
  }
  const memo = new Map<string, number>();
  function sizeOf(id: string): number {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    const node = byId.get(id);
    if (!node) return 0;
    if (node.kind === "file") {
      memo.set(id, node.size);
      return node.size;
    }
    let total = 0;
    for (const child of children.get(id) ?? []) {
      if (child.kind === "folder" && (child.passwordHash || child.vaultVerifier) && !unlocked.has(child.id)) continue;
      total += sizeOf(child.id);
    }
    memo.set(id, total);
    return total;
  }
  return { sizeOf };
}

export async function fillFolderSizes<T extends { id: string; kind: string; size: number; locked?: boolean }>(
  sessionId: string,
  items: T[],
) {
  await migrate();
  const folders = items.filter((item) => item.kind === "folder" && !item.locked);
  if (folders.length === 0) return items;
  const folderIds = [...new Set(folders.map((item) => item.id))];
  const owners = await ownerIdsFor(folderIds);
  if (owners.length === 0) return items;
  const unlocked = await unlockedFolders(sessionId);
  const { sizeOf } = folderSizes(await sizeIndex(owners), unlocked);
  for (const folder of folders) folder.size = sizeOf(folder.id);
  return items;
}
