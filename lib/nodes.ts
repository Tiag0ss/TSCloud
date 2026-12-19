import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import type { RowDataPacket } from "mysql2";
import {
  blobPath,
  decryptText,
  encryptText,
  encryptToFile,
  ensureDataDir,
  nameHash,
  newFileKey,
  readDecrypted,
  unwrapKey,
  wrapKey,
} from "./crypto";
import { execute, query } from "./db";
import { hashPassword, verifyPassword } from "./password";
import { migrate } from "./schema";

export type NodeKind = "folder" | "file";

export type NodeRow = {
  id: string;
  ownerId: string;
  parentId: string | null;
  kind: NodeKind;
  name: string;
  mime: string;
  size: number;
  version: number;
  contentSha: string | null;
  wrappedKey: string | null;
  passwordHash: string | null;
  updatedAt: string;
};

export type PublicNode = {
  id: string;
  parentId: string | null;
  kind: NodeKind;
  name: string;
  mime: string;
  size: number;
  version: number;
  updatedAt: string;
  locked: boolean;
  protected: boolean;
};

async function mapRow(row: RowDataPacket): Promise<NodeRow> {
  return {
    id: row.id,
    ownerId: row.owner_id,
    parentId: row.parent_id,
    kind: row.kind,
    name: await decryptText(row.name_enc),
    mime: row.mime,
    size: Number(row.size),
    version: Number(row.version),
    contentSha: row.content_sha,
    wrappedKey: row.wrapped_key,
    passwordHash: row.password_hash,
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function getNode(id: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT * FROM nodes WHERE id = ?", [id]);
  if (!rows[0]) return null;
  return mapRow(rows[0]);
}

export async function ensureRoot(userId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT * FROM nodes WHERE owner_id = ? AND parent_id IS NULL AND kind = 'folder' LIMIT 1",
    [userId],
  );
  if (rows[0]) return mapRow(rows[0]);
  const id = randomUUID();
  await execute(
    `INSERT INTO nodes (id, owner_id, parent_id, kind, name_enc, name_hash, updated_at)
     VALUES (?, ?, NULL, 'folder', ?, ?, NOW())`,
    [id, userId, await encryptText(""), await nameHash(null, "")],
  );
  return (await getNode(id))!;
}

export async function isUnlocked(sessionId: string, folderId: string) {
  const rows = await query<RowDataPacket[]>(
    "SELECT folder_id FROM folder_unlocks WHERE session_id = ? AND folder_id = ? AND expires_at > NOW()",
    [sessionId, folderId],
  );
  return rows.length > 0;
}

export async function unlockFolder(sessionId: string, folder: NodeRow, password: string) {
  if (!folder.passwordHash) return true;
  const ok = await verifyPassword(password, folder.passwordHash);
  if (!ok) return false;
  await execute(
    `INSERT INTO folder_unlocks (session_id, folder_id, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 12 HOUR))
     ON DUPLICATE KEY UPDATE expires_at = DATE_ADD(NOW(), INTERVAL 12 HOUR)`,
    [sessionId, folder.id],
  );
  return true;
}

export async function ancestorLocked(sessionId: string, node: NodeRow) {
  let current: NodeRow | null = node;
  while (current) {
    if (current.kind === "folder" && current.passwordHash && !(await isUnlocked(sessionId, current.id))) {
      return current;
    }
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  return null;
}

export async function listChildren(ownerId: string, parentId: string) {
  const rows = await query<RowDataPacket[]>(
    "SELECT * FROM nodes WHERE owner_id = ? AND parent_id = ?",
    [ownerId, parentId],
  );
  const nodes = await Promise.all(rows.map(mapRow));
  nodes.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    return a.name.localeCompare(b.name, "pt");
  });
  return nodes;
}

export function toPublic(node: NodeRow, locked: boolean): PublicNode {
  return {
    id: node.id,
    parentId: node.parentId,
    kind: node.kind,
    name: node.name,
    mime: node.mime,
    size: node.size,
    version: node.version,
    updatedAt: node.updatedAt,
    locked,
    protected: Boolean(node.passwordHash),
  };
}

async function recordChange(ownerId: string, nodeId: string, action: string) {
  await execute("INSERT INTO changes (owner_id, node_id, action, created_at) VALUES (?, ?, ?, NOW())", [
    ownerId,
    nodeId,
    action,
  ]);
}

export async function createFolder(ownerId: string, parentId: string, name: string) {
  const id = randomUUID();
  await execute(
    `INSERT INTO nodes (id, owner_id, parent_id, kind, name_enc, name_hash, updated_at)
     VALUES (?, ?, ?, 'folder', ?, ?, NOW())`,
    [id, ownerId, parentId, await encryptText(name), await nameHash(parentId, name)],
  );
  await recordChange(ownerId, id, "upsert");
  return (await getNode(id))!;
}

export async function findChild(ownerId: string, parentId: string, name: string) {
  const rows = await query<RowDataPacket[]>(
    "SELECT * FROM nodes WHERE owner_id = ? AND parent_id = ? AND name_hash = ?",
    [ownerId, parentId, await nameHash(parentId, name)],
  );
  if (!rows[0]) return null;
  return mapRow(rows[0]);
}

export async function setFolderPassword(folder: NodeRow, password: string | null) {
  const hash = password ? await hashPassword(password) : null;
  await execute("UPDATE nodes SET password_hash = ?, updated_at = NOW() WHERE id = ?", [hash, folder.id]);
  await recordChange(folder.ownerId, folder.id, "upsert");
}

export async function renameNode(node: NodeRow, name: string) {
  await execute("UPDATE nodes SET name_enc = ?, name_hash = ?, updated_at = NOW(), version = version + 1 WHERE id = ?", [
    await encryptText(name),
    await nameHash(node.parentId, name),
    node.id,
  ]);
  await recordChange(node.ownerId, node.id, "upsert");
}

export async function moveNode(node: NodeRow, parentId: string) {
  await execute("UPDATE nodes SET parent_id = ?, name_hash = ?, updated_at = NOW() WHERE id = ?", [
    parentId,
    await nameHash(parentId, node.name),
    node.id,
  ]);
  await recordChange(node.ownerId, node.id, "upsert");
}

async function collectTree(node: NodeRow): Promise<NodeRow[]> {
  const out = [node];
  if (node.kind === "folder") {
    const children = await listChildren(node.ownerId, node.id);
    for (const child of children) out.push(...(await collectTree(child)));
  }
  return out;
}

export async function deleteNode(node: NodeRow) {
  const tree = await collectTree(node);
  for (const item of tree) {
    if (item.kind === "file") {
      await unlink(blobPath(item.id)).catch(() => undefined);
    }
    await execute("DELETE FROM share_links WHERE node_id = ?", [item.id]);
    await execute("DELETE FROM folder_unlocks WHERE folder_id = ?", [item.id]);
    await execute("DELETE FROM nodes WHERE id = ?", [item.id]);
    await recordChange(item.ownerId, item.id, "delete");
  }
}

export async function writeFileNode(opts: {
  ownerId: string;
  parentId: string;
  name: string;
  mime: string;
  source: AsyncIterable<Uint8Array>;
  existing?: NodeRow | null;
}) {
  await ensureDataDir();
  const fileKey = newFileKey();
  const id = opts.existing?.id ?? randomUUID();
  const tmpId = `${id}.${randomUUID()}`;
  const written = await encryptToFile(blobPath(tmpId), fileKey, opts.source);
  const { rename } = await import("node:fs/promises");
  const { mkdir } = await import("node:fs/promises");
  const dest = blobPath(id);
  await mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
  await rename(blobPath(tmpId), dest);
  const wrapped = await wrapKey(fileKey);
  if (opts.existing) {
    await execute(
      `UPDATE nodes SET mime = ?, size = ?, version = version + 1, content_sha = ?, wrapped_key = ?, updated_at = NOW()
       WHERE id = ?`,
      [opts.mime, written.size, written.sha256, wrapped, id],
    );
  } else {
    await execute(
      `INSERT INTO nodes (id, owner_id, parent_id, kind, name_enc, name_hash, mime, size, version, content_sha, wrapped_key, updated_at)
       VALUES (?, ?, ?, 'file', ?, ?, ?, ?, 1, ?, ?, NOW())`,
      [
        id,
        opts.ownerId,
        opts.parentId,
        await encryptText(opts.name),
        await nameHash(opts.parentId, opts.name),
        opts.mime,
        written.size,
        written.sha256,
        wrapped,
      ],
    );
  }
  await recordChange(opts.ownerId, id, "upsert");
  return (await getNode(id))!;
}

export async function readFileBytes(node: NodeRow) {
  if (!node.wrappedKey) throw new Error("missing key");
  const key = await unwrapKey(node.wrappedKey);
  return readDecrypted(blobPath(node.id), key);
}

export async function fileKeyOf(node: NodeRow) {
  if (!node.wrappedKey) throw new Error("missing key");
  return unwrapKey(node.wrappedKey);
}

export async function nodePath(node: NodeRow) {
  const parts: string[] = [];
  let current: NodeRow | null = node;
  while (current && current.parentId) {
    parts.unshift(current.name);
    current = await getNode(current.parentId);
  }
  return parts.join("/");
}

export async function listAll(ownerId: string) {
  const rows = await query<RowDataPacket[]>("SELECT * FROM nodes WHERE owner_id = ?", [ownerId]);
  return Promise.all(rows.map(mapRow));
}

export async function changesSince(ownerId: string, since: number) {
  return query<RowDataPacket[]>(
    "SELECT id, node_id, action FROM changes WHERE owner_id = ? AND id > ? ORDER BY id ASC LIMIT 500",
    [ownerId, since],
  );
}

export function mimeFor(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    txt: "text/plain",
    md: "text/markdown",
    csv: "text/csv",
    json: "application/json",
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  };
  return map[ext] ?? "application/octet-stream";
}

export function isTextName(name: string) {
  return /\.(txt|md|csv|json)$/i.test(name);
}

export function isOfficeName(name: string) {
  return /\.(docx|xlsx|pptx)$/i.test(name);
}

export function conflictName(name: string) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return `${name} (conflito ${stamp})`;
  return `${name.slice(0, dot)} (conflito ${stamp})${name.slice(dot)}`;
}
