import { randomUUID } from "node:crypto";
import { copyFile, mkdir, unlink } from "node:fs/promises";
import type { RowDataPacket } from "mysql2";
import { blobPath, decryptText, encryptText, versionBlobPath } from "./crypto";
import { execute, query } from "./db";
import { errorMessage, logger } from "./logger";
import { migrate } from "./schema";
import { historyContentDays } from "./settings";

export type ActivityAction =
  | "create"
  | "update"
  | "rename"
  | "move"
  | "delete"
  | "share"
  | "protect"
  | "unprotect"
  | "restore";

export type ActivityInput = {
  ownerId: string;
  nodeId: string;
  parentId: string | null;
  kind: "folder" | "file";
  name: string;
  path: string;
  action: ActivityAction;
};

export type ActivityItem = {
  id: number;
  nodeId: string;
  parentId: string | null;
  kind: "folder" | "file";
  action: ActivityAction;
  name: string;
  path: string;
  createdAt: string;
};

export type FileSnapshot = {
  id: string;
  ownerId: string;
  mime: string;
  size: number;
  version: number;
  contentSha: string | null;
  wrappedKey: string | null;
};

export type FileVersion = {
  id: string;
  nodeId: string;
  version: number;
  mime: string;
  size: number;
  contentSha: string | null;
  wrappedKey: string;
  createdAt: string;
  current: boolean;
  available: boolean;
};

const MAX_VERSIONS = 30;
const MAX_ACTIVITY = 500;

function mapVersion(row: RowDataPacket): FileVersion {
  return {
    id: row.id,
    nodeId: row.node_id,
    version: Number(row.version),
    mime: row.mime,
    size: Number(row.size),
    contentSha: row.content_sha,
    wrappedKey: row.wrapped_key,
    createdAt: new Date(row.created_at).toISOString(),
    current: false,
    available: Boolean(row.wrapped_key),
  };
}

function cutoffDate(days: number) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

export function historyContentAvailable(version: Pick<FileVersion, "current" | "wrappedKey" | "createdAt">, days: number) {
  if (version.current) return Boolean(version.wrappedKey);
  if (!version.wrappedKey) return false;
  return new Date(version.createdAt).getTime() > cutoffDate(days).getTime();
}

async function dropVersionBlob(id: string) {
  try {
    await unlink(versionBlobPath(id));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") logger.warn("version blob unlink failed", { error: errorMessage(error) });
  }
}

export async function purgeExpiredVersionContent() {
  await migrate();
  const days = await historyContentDays();
  const rows = await query<RowDataPacket[]>(
    "SELECT id FROM file_versions WHERE wrapped_key <> '' AND created_at <= DATE_SUB(NOW(), INTERVAL ? DAY)",
    [days],
  );
  for (const row of rows) {
    await dropVersionBlob(row.id);
    await execute("UPDATE file_versions SET wrapped_key = '' WHERE id = ?", [row.id]);
  }
}

export async function versionHasContent(version: FileVersion) {
  await purgeExpiredVersionContent();
  if (version.current) return Boolean(version.wrappedKey);
  const days = await historyContentDays();
  if (historyContentAvailable(version, days)) return true;
  if (version.wrappedKey) {
    await dropVersionBlob(version.id);
    await execute("UPDATE file_versions SET wrapped_key = '' WHERE id = ?", [version.id]);
    version.wrappedKey = "";
    version.available = false;
  }
  return false;
}

export async function recordActivity(entry: ActivityInput) {
  await migrate();
  await execute(
    `INSERT INTO activity (owner_id, node_id, parent_id, kind, action, name_enc, path_enc, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
    [
      entry.ownerId,
      entry.nodeId,
      entry.parentId,
      entry.kind,
      entry.action,
      await encryptText(entry.name),
      await encryptText(entry.path),
    ],
  );
  const extra = await query<RowDataPacket[]>(
    "SELECT id FROM activity WHERE owner_id = ? ORDER BY id DESC LIMIT 1 OFFSET ?",
    [entry.ownerId, MAX_ACTIVITY],
  );
  if (extra[0]) {
    await execute("DELETE FROM activity WHERE owner_id = ? AND id <= ?", [entry.ownerId, extra[0].id]);
  }
}

export async function listActivity(ownerId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT * FROM activity WHERE owner_id = ? ORDER BY id DESC LIMIT 200",
    [ownerId],
  );
  const items: ActivityItem[] = [];
  for (const row of rows) {
    items.push({
      id: Number(row.id),
      nodeId: row.node_id,
      parentId: row.parent_id,
      kind: row.kind,
      action: row.action,
      name: await decryptText(row.name_enc),
      path: await decryptText(row.path_enc),
      createdAt: new Date(row.created_at).toISOString(),
    });
  }
  return items;
}

async function pruneVersions(nodeId: string) {
  const rows = await query<RowDataPacket[]>(
    "SELECT id FROM file_versions WHERE node_id = ? ORDER BY version DESC, created_at DESC",
    [nodeId],
  );
  const extra = rows.slice(MAX_VERSIONS - 1);
  for (const row of extra) {
    await dropVersionBlob(row.id);
    await execute("DELETE FROM file_versions WHERE id = ?", [row.id]);
  }
}

export async function archiveCurrentVersion(node: FileSnapshot) {
  if (!node.wrappedKey) return;
  await migrate();
  const id = randomUUID();
  const dest = versionBlobPath(id);
  await mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
  try {
    await copyFile(blobPath(node.id), dest);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return;
    throw error;
  }
  await execute(
    `INSERT INTO file_versions (id, node_id, owner_id, version, mime, size, content_sha, wrapped_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [id, node.id, node.ownerId, node.version, node.mime, node.size, node.contentSha, node.wrappedKey],
  );
  await pruneVersions(node.id);
}

export async function listFileVersions(node: FileSnapshot & { updatedAt: string }) {
  await migrate();
  await purgeExpiredVersionContent();
  const days = await historyContentDays();
  const rows = await query<RowDataPacket[]>(
    "SELECT * FROM file_versions WHERE node_id = ? AND owner_id = ? ORDER BY version DESC, created_at DESC",
    [node.id, node.ownerId],
  );
  const versions: FileVersion[] = [];
  if (node.wrappedKey) {
    versions.push({
      id: "current",
      nodeId: node.id,
      version: node.version,
      mime: node.mime,
      size: node.size,
      contentSha: node.contentSha,
      wrappedKey: node.wrappedKey,
      createdAt: node.updatedAt,
      current: true,
      available: true,
    });
  }
  for (const row of rows) {
    const version = mapVersion(row);
    version.available = historyContentAvailable(version, days);
    versions.push(version);
  }
  return versions;
}

export async function getFileVersion(ownerId: string, nodeId: string, versionId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT * FROM file_versions WHERE id = ? AND node_id = ? AND owner_id = ?",
    [versionId, nodeId, ownerId],
  );
  if (!rows[0]) return null;
  const version = mapVersion(rows[0]);
  version.available = await versionHasContent(version);
  return version;
}

export async function deleteFileVersions(nodeId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT id FROM file_versions WHERE node_id = ?", [nodeId]);
  for (const row of rows) {
    await dropVersionBlob(row.id);
  }
  await execute("DELETE FROM file_versions WHERE node_id = ?", [nodeId]);
}

export async function restoreFileVersion(node: FileSnapshot, version: FileVersion) {
  await archiveCurrentVersion(node);
  const dest = blobPath(node.id);
  await mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
  await copyFile(versionBlobPath(version.id), dest);
  await execute(
    `UPDATE nodes SET mime = ?, size = ?, version = version + 1, content_sha = ?, wrapped_key = ?, updated_at = NOW()
     WHERE id = ?`,
    [version.mime, version.size, version.contentSha, version.wrappedKey, node.id],
  );
}
