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
import {
  archiveCurrentVersion,
  deleteFileVersions,
  getFileVersion,
  recordActivity,
  restoreFileVersion,
  versionHasContent,
  type ActivityAction,
} from "./history";
import { FOLDER_UNLOCK_IDLE_MINUTES } from "./config";
import { assertQuota } from "./quota";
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
  vaultSalt: string | null;
  vaultVerifier: string | null;
  vaultCheck: string | null;
  contentSealed: boolean;
  nameSealed: boolean;
  nameEnc: string | null;
  color: string | null;
  icon: string | null;
  updatedAt: string;
  trashedAt: string | null;
};

export function folderProtected(node: Pick<NodeRow, "passwordHash" | "vaultVerifier">) {
  return Boolean(node.passwordHash || node.vaultVerifier);
}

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
  sealed: boolean;
  nameSealed: boolean;
  nameEnc: string | null;
  color: string | null;
  icon: string | null;
};

async function mapRow(row: RowDataPacket): Promise<NodeRow> {
  return {
    id: row.id,
    ownerId: row.owner_id,
    parentId: row.parent_id,
    kind: row.kind,
    name: row.name_sealed ? "" : await decryptText(row.name_enc),
    mime: row.mime,
    size: Number(row.size),
    version: Number(row.version),
    contentSha: row.content_sha,
    wrappedKey: row.wrapped_key,
    passwordHash: row.password_hash,
    vaultSalt: row.vault_salt ?? null,
    vaultVerifier: row.vault_verifier ?? null,
    vaultCheck: row.vault_check ?? null,
    contentSealed: Boolean(row.content_sealed),
    nameSealed: Boolean(row.name_sealed),
    nameEnc: row.name_sealed ? await decryptText(row.name_enc) : null,
    color: row.folder_color ?? null,
    icon: row.folder_icon ?? null,
    updatedAt: new Date(row.updated_at).toISOString(),
    trashedAt: row.trashed_at ? new Date(row.trashed_at).toISOString() : null,
  };
}

export async function getNode(id: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT * FROM nodes WHERE id = ?", [id]);
  if (!rows[0]) return null;
  return mapRow(rows[0]);
}

export function isDriveRoot(node: NodeRow) {
  return node.parentId === null && node.kind === "folder" && !node.nameSealed && node.name === "";
}

export async function ensureRoot(userId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT * FROM nodes WHERE owner_id = ? AND parent_id IS NULL AND kind = 'folder' AND name_hash = ? LIMIT 1",
    [userId, await nameHash(null, "")],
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

export async function listTopLevel(ownerId: string, includeTrashed = false) {
  const trash = includeTrashed ? "" : " AND trashed_at IS NULL";
  const rows = await query<RowDataPacket[]>(
    `SELECT * FROM nodes WHERE owner_id = ? AND parent_id IS NULL${trash}`,
    [ownerId],
  );
  const nodes = await Promise.all(rows.map(mapRow));
  nodes.sort((a, b) => {
    if (isDriveRoot(a) !== isDriveRoot(b)) return isDriveRoot(a) ? -1 : 1;
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    return a.name.localeCompare(b.name, "pt");
  });
  return nodes;
}

export async function isUnlocked(sessionId: string, folderId: string) {
  const rows = await query<RowDataPacket[]>(
    "SELECT folder_id FROM folder_unlocks WHERE session_id = ? AND folder_id = ? AND expires_at > NOW()",
    [sessionId, folderId],
  );
  if (rows.length > 0) return true;
  const deviceRows = await query<RowDataPacket[]>(
    `SELECT d.password_hash AS stored_hash, COALESCE(n.vault_verifier, n.password_hash) AS folder_hash
     FROM device_unlocks d
     JOIN nodes n ON n.id = d.folder_id
     WHERE d.device_id = ? AND d.folder_id = ?`,
    [sessionId, folderId],
  );
  const row = deviceRows[0];
  const current = row?.folder_hash;
  return Boolean(current) && row.stored_hash === current;
}

export async function unlockDeviceFolder(deviceId: string, folder: NodeRow, password: string) {
  if (!folderProtected(folder)) return true;
  if (folder.vaultVerifier) return false;
  if (!folder.passwordHash) return false;
  const ok = await verifyPassword(password, folder.passwordHash);
  if (!ok) return false;
  await execute(
    `INSERT INTO device_unlocks (device_id, folder_id, password_hash)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
    [deviceId, folder.id, folder.passwordHash],
  );
  return true;
}

export async function unlockDeviceVault(deviceId: string, folder: NodeRow, authKeyHex: string) {
  if (!folder.vaultVerifier) return false;
  const { vaultAuthMatches } = await import("./vault");
  if (!vaultAuthMatches(authKeyHex, folder.vaultVerifier)) return false;
  await execute(
    `INSERT INTO device_unlocks (device_id, folder_id, password_hash)
     VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash)`,
    [deviceId, folder.id, folder.vaultVerifier],
  );
  return true;
}

export async function lockDeviceFolder(deviceId: string, folderId: string) {
  await execute("DELETE FROM device_unlocks WHERE device_id = ? AND folder_id = ?", [deviceId, folderId]);
}

export async function unlockFolder(sessionId: string, folder: NodeRow, password: string) {
  if (!folderProtected(folder)) return true;
  if (folder.vaultVerifier || !folder.passwordHash) return false;
  const ok = await verifyPassword(password, folder.passwordHash);
  if (!ok) return false;
  await execute(
    `INSERT INTO folder_unlocks (session_id, folder_id, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))
     ON DUPLICATE KEY UPDATE expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE)`,
    [sessionId, folder.id, FOLDER_UNLOCK_IDLE_MINUTES, FOLDER_UNLOCK_IDLE_MINUTES],
  );
  return true;
}

export async function unlockVaultFolder(sessionId: string, folder: NodeRow, authKeyHex: string) {
  if (!folder.vaultVerifier) return false;
  const { vaultAuthMatches } = await import("./vault");
  if (!vaultAuthMatches(authKeyHex, folder.vaultVerifier)) return false;
  await execute(
    `INSERT INTO folder_unlocks (session_id, folder_id, expires_at)
     VALUES (?, ?, DATE_ADD(NOW(), INTERVAL ? MINUTE))
     ON DUPLICATE KEY UPDATE expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE)`,
    [sessionId, folder.id, FOLDER_UNLOCK_IDLE_MINUTES, FOLDER_UNLOCK_IDLE_MINUTES],
  );
  return true;
}

export async function touchFolderUnlocks(sessionId: string) {
  await execute(
    "UPDATE folder_unlocks SET expires_at = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE session_id = ? AND expires_at > NOW()",
    [FOLDER_UNLOCK_IDLE_MINUTES, sessionId],
  );
}

export async function lockFolderUnlocks(sessionId: string) {
  await execute("DELETE FROM folder_unlocks WHERE session_id = ?", [sessionId]);
}

export async function lockUnlocksOutside(sessionId: string, node: NodeRow) {
  const keep = new Set<string>();
  let current: NodeRow | null = node;
  while (current) {
    keep.add(current.id);
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  const rows = await query<RowDataPacket[]>(
    "SELECT folder_id FROM folder_unlocks WHERE session_id = ?",
    [sessionId],
  );
  for (const row of rows) {
    const folderId = String(row.folder_id);
    if (!keep.has(folderId)) {
      await execute("DELETE FROM folder_unlocks WHERE session_id = ? AND folder_id = ?", [sessionId, folderId]);
    }
  }
}

export async function ancestorLocked(sessionId: string, node: NodeRow) {
  let current: NodeRow | null = node;
  while (current) {
    if (current.kind === "folder" && folderProtected(current) && !(await isUnlocked(sessionId, current.id))) {
      return current;
    }
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  return null;
}

export async function listChildren(ownerId: string, parentId: string | null, includeTrashed = false) {
  const trash = includeTrashed ? "" : " AND trashed_at IS NULL";
  const rows = parentId
    ? await query<RowDataPacket[]>(`SELECT * FROM nodes WHERE owner_id = ? AND parent_id = ?${trash}`, [ownerId, parentId])
    : await query<RowDataPacket[]>(`SELECT * FROM nodes WHERE owner_id = ? AND parent_id IS NULL${trash}`, [ownerId]);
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
    protected: folderProtected(node),
    sealed: node.contentSealed,
    nameSealed: node.nameSealed,
    nameEnc: node.nameEnc,
    color: node.kind === "folder" ? node.color : null,
    icon: node.kind === "folder" ? node.icon : null,
  };
}

export async function recordChange(ownerId: string, nodeId: string, action: string) {
  await execute("INSERT INTO changes (owner_id, node_id, action, created_at) VALUES (?, ?, ?, NOW())", [
    ownerId,
    nodeId,
    action,
  ]);
}

async function note(node: NodeRow, action: ActivityAction) {
  await recordActivity({
    ownerId: node.ownerId,
    nodeId: node.id,
    parentId: node.parentId,
    kind: node.kind,
    name: node.nameSealed ? "protected" : node.name,
    path: node.nameSealed ? "protected" : await nodePath(node),
    action,
  });
}

export async function noteShare(node: NodeRow) {
  await note(node, "share");
}

export async function noteDelete(node: NodeRow) {
  await note(node, "delete");
}

export async function createFolder(
  ownerId: string,
  parentId: string | null,
  name: string,
  sealed?: { nameEnc: string; nameHash: string },
) {
  const id = randomUUID();
  await execute(
    `INSERT INTO nodes (id, owner_id, parent_id, kind, name_enc, name_hash, name_sealed, updated_at)
     VALUES (?, ?, ?, 'folder', ?, ?, ?, NOW())`,
    [
      id,
      ownerId,
      parentId,
      sealed ? await encryptText(sealed.nameEnc) : await encryptText(name),
      sealed ? sealed.nameHash : await nameHash(parentId, name),
      sealed ? 1 : 0,
    ],
  );
  await recordChange(ownerId, id, "upsert");
  const folder = (await getNode(id))!;
  await note(folder, "create");
  return folder;
}

export async function findChildByHash(ownerId: string, parentId: string | null, hash: string) {
  const rows = parentId
    ? await query<RowDataPacket[]>(
        "SELECT * FROM nodes WHERE owner_id = ? AND parent_id = ? AND name_hash = ? AND trashed_at IS NULL",
        [ownerId, parentId, hash],
      )
    : await query<RowDataPacket[]>(
        "SELECT * FROM nodes WHERE owner_id = ? AND parent_id IS NULL AND name_hash = ? AND trashed_at IS NULL",
        [ownerId, hash],
      );
  if (!rows[0]) return null;
  return mapRow(rows[0]);
}

export async function findChild(ownerId: string, parentId: string | null, name: string) {
  const hash = await nameHash(parentId, name);
  const rows = parentId
    ? await query<RowDataPacket[]>(
        "SELECT * FROM nodes WHERE owner_id = ? AND parent_id = ? AND name_hash = ? AND trashed_at IS NULL",
        [ownerId, parentId, hash],
      )
    : await query<RowDataPacket[]>(
        "SELECT * FROM nodes WHERE owner_id = ? AND parent_id IS NULL AND name_hash = ? AND trashed_at IS NULL",
        [ownerId, hash],
      );
  if (!rows[0]) return null;
  return mapRow(rows[0]);
}

export async function setFolderStyle(folder: NodeRow, color: string | null, icon: string | null) {
  await execute("UPDATE nodes SET folder_color = ?, folder_icon = ?, updated_at = NOW() WHERE id = ?", [
    color,
    icon,
    folder.id,
  ]);
  await recordChange(folder.ownerId, folder.id, "upsert");
}

export async function clearFolderUnlocks(folderId: string) {
  await execute("DELETE FROM folder_unlocks WHERE folder_id = ?", [folderId]);
  await execute("DELETE FROM device_unlocks WHERE folder_id = ?", [folderId]);
}

export async function setFolderPassword(folder: NodeRow, password: string | null) {
  const hash = password ? await hashPassword(password) : null;
  await execute("UPDATE nodes SET password_hash = ?, updated_at = NOW() WHERE id = ?", [hash, folder.id]);
  await clearFolderUnlocks(folder.id);
  await recordChange(folder.ownerId, folder.id, "upsert");
  const fresh = await getNode(folder.id);
  if (fresh) await note(fresh, password ? "protect" : "unprotect");
}

export async function listProtectedFolders(ownerId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT id, parent_id, name_enc, name_sealed, vault_verifier FROM nodes
     WHERE owner_id = ? AND kind = 'folder' AND (password_hash IS NOT NULL OR vault_verifier IS NOT NULL) AND trashed_at IS NULL
     ORDER BY updated_at DESC`,
    [ownerId],
  );
  const byId = new Map<string, { id: string; parentId: string | null; name: string; vault: boolean }>();
  for (const row of rows) {
    byId.set(row.id as string, {
      id: row.id as string,
      parentId: (row.parent_id as string | null) ?? null,
      name: row.name_sealed ? "protected" : await decryptText(row.name_enc as string),
      vault: Boolean(row.vault_verifier),
    });
  }
  const all = await query<RowDataPacket[]>(
    "SELECT id, parent_id, name_enc, name_sealed FROM nodes WHERE owner_id = ? AND kind = 'folder' AND trashed_at IS NULL",
    [ownerId],
  );
  const names = new Map<string, { parentId: string | null; name: string }>();
  for (const row of all) {
    names.set(row.id as string, {
      parentId: (row.parent_id as string | null) ?? null,
      name: row.name_sealed ? "protected" : await decryptText(row.name_enc as string),
    });
  }
  function pathFor(id: string) {
    const parts: string[] = [];
    let current: string | null = id;
    while (current) {
      const node = names.get(current);
      if (!node) break;
      if (node.name) parts.unshift(node.name);
      current = node.parentId;
    }
    return parts.join(" / ") || "/";
  }
  return [...byId.values()].map((item) => ({ id: item.id, name: item.name, path: pathFor(item.id), vault: item.vault }));
}

export async function renameNode(node: NodeRow, name: string, sealed?: { nameEnc: string; nameHash: string }) {
  await execute(
    "UPDATE nodes SET name_enc = ?, name_hash = ?, name_sealed = ?, updated_at = NOW(), version = version + 1 WHERE id = ?",
    [
      sealed ? await encryptText(sealed.nameEnc) : await encryptText(name),
      sealed ? sealed.nameHash : await nameHash(node.parentId, name),
      sealed ? 1 : 0,
      node.id,
    ],
  );
  await recordChange(node.ownerId, node.id, "upsert");
  const fresh = await getNode(node.id);
  if (fresh) await note(fresh, "rename");
}

export async function isInsideFolder(folderId: string, nodeId: string) {
  let current = await getNode(nodeId);
  while (current) {
    if (current.id === folderId) return true;
    if (!current.parentId) return false;
    current = await getNode(current.parentId);
  }
  return false;
}

export async function moveNode(node: NodeRow, parentId: string | null, sealedHash?: string) {
  await execute("UPDATE nodes SET parent_id = ?, name_hash = ?, updated_at = NOW() WHERE id = ?", [
    parentId,
    sealedHash ?? (await nameHash(parentId, node.name)),
    node.id,
  ]);
  await recordChange(node.ownerId, node.id, "upsert");
  const fresh = await getNode(node.id);
  if (fresh) await note(fresh, "move");
}

async function collectTree(node: NodeRow): Promise<NodeRow[]> {
  const out = [node];
  if (node.kind === "folder") {
    const children = await listChildren(node.ownerId, node.id, true);
    for (const child of children) out.push(...(await collectTree(child)));
  }
  return out;
}

export async function deleteNode(node: NodeRow) {
  await note(node, "delete");
  const tree = await collectTree(node);
  for (const item of tree) {
    if (item.kind === "file") {
      await unlink(blobPath(item.id)).catch(() => undefined);
      await deleteFileVersions(item.id);
    }
    await execute("DELETE FROM share_links WHERE node_id = ?", [item.id]);
    await execute("DELETE FROM node_grants WHERE node_id = ?", [item.id]);
    await execute("DELETE FROM folder_unlocks WHERE folder_id = ?", [item.id]);
    await execute("DELETE FROM favorites WHERE node_id = ?", [item.id]);
    await execute("DELETE FROM nodes WHERE id = ?", [item.id]);
    await recordChange(item.ownerId, item.id, "delete");
  }
}

export async function writeFileNode(opts: {
  ownerId: string;
  parentId: string | null;
  name: string;
  mime: string;
  source: AsyncIterable<Uint8Array>;
  existing?: NodeRow | null;
  contentSealed?: boolean;
  plainSize?: number;
  plainSha?: string | null;
  sealedName?: { nameEnc: string; nameHash: string };
  mtime?: Date | null;
}) {
  await ensureDataDir();
  const fileKey = newFileKey();
  const id = opts.existing?.id ?? randomUUID();
  const tmpId = `${id}.${randomUUID()}`;
  const written = await encryptToFile(blobPath(tmpId), fileKey, opts.source);
  try {
    await assertQuota(opts.ownerId, written.size - (opts.existing?.size ?? 0));
  } catch (error) {
    await unlink(blobPath(tmpId)).catch(() => undefined);
    throw error;
  }
  const { rename } = await import("node:fs/promises");
  const { mkdir } = await import("node:fs/promises");
  const dest = blobPath(id);
  await mkdir(dest.slice(0, dest.lastIndexOf("/")), { recursive: true });
  try {
    if (opts.existing) await archiveCurrentVersion(opts.existing);
    await rename(blobPath(tmpId), dest);
  } catch (error) {
    await unlink(blobPath(tmpId)).catch(() => undefined);
    throw error;
  }
  const wrapped = await wrapKey(fileKey);
  const sealed = Boolean(opts.contentSealed);
  const size = sealed && typeof opts.plainSize === "number" ? opts.plainSize : written.size;
  const sha = sealed && opts.plainSha ? opts.plainSha : written.sha256;
  const stamp = opts.mtime instanceof Date && !Number.isNaN(opts.mtime.getTime())
    ? opts.mtime.toISOString().slice(0, 19).replace("T", " ")
    : null;
  if (opts.existing) {
    if (stamp) {
      await execute(
        `UPDATE nodes SET mime = ?, size = ?, version = version + 1, content_sha = ?, wrapped_key = ?, content_sealed = ?, updated_at = ?
         WHERE id = ?`,
        [opts.mime, size, sha, wrapped, sealed ? 1 : 0, stamp, id],
      );
    } else {
      await execute(
        `UPDATE nodes SET mime = ?, size = ?, version = version + 1, content_sha = ?, wrapped_key = ?, content_sealed = ?, updated_at = NOW()
         WHERE id = ?`,
        [opts.mime, size, sha, wrapped, sealed ? 1 : 0, id],
      );
    }
  } else if (stamp) {
    await execute(
      `INSERT INTO nodes (id, owner_id, parent_id, kind, name_enc, name_hash, name_sealed, mime, size, version, content_sha, wrapped_key, content_sealed, updated_at)
       VALUES (?, ?, ?, 'file', ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      [
        id,
        opts.ownerId,
        opts.parentId,
        opts.sealedName ? await encryptText(opts.sealedName.nameEnc) : await encryptText(opts.name),
        opts.sealedName ? opts.sealedName.nameHash : await nameHash(opts.parentId, opts.name),
        opts.sealedName ? 1 : 0,
        opts.mime,
        size,
        sha,
        wrapped,
        sealed ? 1 : 0,
        stamp,
      ],
    );
  } else {
    await execute(
      `INSERT INTO nodes (id, owner_id, parent_id, kind, name_enc, name_hash, name_sealed, mime, size, version, content_sha, wrapped_key, content_sealed, updated_at)
       VALUES (?, ?, ?, 'file', ?, ?, ?, ?, ?, 1, ?, ?, ?, NOW())`,
      [
        id,
        opts.ownerId,
        opts.parentId,
        opts.sealedName ? await encryptText(opts.sealedName.nameEnc) : await encryptText(opts.name),
        opts.sealedName ? opts.sealedName.nameHash : await nameHash(opts.parentId, opts.name),
        opts.sealedName ? 1 : 0,
        opts.mime,
        size,
        sha,
        wrapped,
        sealed ? 1 : 0,
      ],
    );
  }
  await recordChange(opts.ownerId, id, "upsert");
  const saved = (await getNode(id))!;
  await note(saved, opts.existing ? "update" : "create");
  return saved;
}

export async function restoreOwnedVersion(node: NodeRow, versionId: string) {
  if (node.kind !== "file" || versionId === "current") return null;
  const version = await getFileVersion(node.ownerId, node.id, versionId);
  if (!version || !(await versionHasContent(version))) return null;
  await assertQuota(node.ownerId, version.size - node.size);
  await restoreFileVersion(node, version);
  await recordChange(node.ownerId, node.id, "upsert");
  const fresh = await getNode(node.id);
  if (fresh) await note(fresh, "restore");
  return fresh;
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
  while (current) {
    if (current.nameSealed) parts.unshift("protected");
    else if (current.name) parts.unshift(current.name);
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  return parts.join("/");
}

export async function listAll(ownerId: string) {
  const rows = await query<RowDataPacket[]>("SELECT * FROM nodes WHERE owner_id = ? AND trashed_at IS NULL", [ownerId]);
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
