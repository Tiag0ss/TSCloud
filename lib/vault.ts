import { createHash, timingSafeEqual } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { execute, query } from "./db";
import { folderProtected, getNode, listChildren, type NodeRow } from "./nodes";

export function vaultReady(node: Pick<NodeRow, "vaultSalt" | "vaultVerifier" | "vaultCheck">) {
  return Boolean(node.vaultSalt && node.vaultVerifier && node.vaultCheck);
}

export const VAULT_NAME_HASH = /^[0-9a-f]{64}$/;

export function sealedNameOk(value: string) {
  return value.length >= 24 && value.length <= 512 && /^[A-Za-z0-9+/=]+$/.test(value);
}

export function hashVaultAuth(authKeyHex: string) {
  return createHash("sha256").update(authKeyHex, "utf8").digest("hex");
}

export function vaultAuthMatches(authKeyHex: string, verifier: string) {
  const got = Buffer.from(hashVaultAuth(authKeyHex), "hex");
  const expected = Buffer.from(verifier, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}

export async function vaultFolderOf(node: NodeRow) {
  let current: NodeRow | null = node;
  while (current) {
    if (current.kind === "folder" && vaultReady(current)) return current;
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  return null;
}

export async function vaultIdOf(node: NodeRow) {
  const folder = await vaultFolderOf(node.kind === "folder" && vaultReady(node) ? { ...node, parentId: node.parentId } : node);
  if (node.kind === "folder" && vaultReady(node)) return node.id;
  return folder?.id ?? null;
}

export async function inVault(node: NodeRow) {
  if (node.kind === "folder" && vaultReady(node)) return true;
  return Boolean(await vaultFolderOf(node));
}

export async function containsProtectedDescendant(folder: NodeRow) {
  const children = await listChildren(folder.ownerId, folder.id, true);
  for (const child of children) {
    if (child.kind === "folder" && folderProtected(child)) return true;
    if (child.kind === "folder" && (await containsProtectedDescendant(child))) return true;
  }
  return false;
}

export async function shareBlocked(node: NodeRow) {
  if (folderProtected(node)) return true;
  let current: NodeRow | null = node;
  while (current) {
    if (current.kind === "folder" && folderProtected(current)) return true;
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  if (node.kind === "folder" && (await containsProtectedDescendant(node))) return true;
  return false;
}

export async function revokeNodeSharing(nodeId: string) {
  await execute("DELETE FROM share_links WHERE node_id = ?", [nodeId]);
  await execute("DELETE FROM node_grants WHERE node_id = ?", [nodeId]);
}

export async function revokeTreeSharing(folder: NodeRow) {
  await revokeNodeSharing(folder.id);
  const children = await listChildren(folder.ownerId, folder.id, true);
  for (const child of children) {
    if (child.kind === "folder") await revokeTreeSharing(child);
    else await revokeNodeSharing(child.id);
  }
}

export async function listVaultFiles(folder: NodeRow) {
  const files: { id: string; name: string; sealed: boolean; nameSealed: boolean; nameEnc: string | null; parentId: string | null }[] = [];
  async function walk(parent: NodeRow) {
    const children = await listChildren(parent.ownerId, parent.id, true);
    for (const child of children) {
      if (child.kind === "file") {
        files.push({
          id: child.id,
          name: child.name,
          sealed: child.contentSealed,
          nameSealed: child.nameSealed,
          nameEnc: child.nameEnc,
          parentId: child.parentId,
        });
      } else await walk(child);
    }
  }
  await walk(folder);
  return files;
}

export async function listVaultNodes(folder: NodeRow) {
  const nodes: {
    id: string;
    parentId: string | null;
    kind: "folder" | "file";
    name: string;
    nameSealed: boolean;
    nameEnc: string | null;
  }[] = [];
  async function walk(parent: NodeRow) {
    const children = await listChildren(parent.ownerId, parent.id, true);
    for (const child of children) {
      nodes.push({
        id: child.id,
        parentId: child.parentId,
        kind: child.kind,
        name: child.name,
        nameSealed: child.nameSealed,
        nameEnc: child.nameEnc,
      });
      if (child.kind === "folder") await walk(child);
    }
  }
  await walk(folder);
  return nodes;
}

export async function vaultNamesReady(folder: NodeRow) {
  const nodes = await listVaultNodes(folder);
  return nodes.every((node) => node.nameSealed);
}

export async function sealNodeName(nodeId: string, nameEnc: string, nameHash: string) {
  const { encryptText } = await import("./crypto");
  await execute(
    "UPDATE nodes SET name_enc = ?, name_hash = ?, name_sealed = 1, updated_at = NOW() WHERE id = ?",
    [await encryptText(nameEnc), nameHash, nodeId],
  );
}

export async function unsealNodeName(nodeId: string, name: string, parentId: string | null) {
  const { encryptText, nameHash } = await import("./crypto");
  await execute(
    "UPDATE nodes SET name_enc = ?, name_hash = ?, name_sealed = 0, updated_at = NOW() WHERE id = ?",
    [await encryptText(name), await nameHash(parentId, name), nodeId],
  );
}

export async function vaultFilesReady(folder: NodeRow) {
  const files = await listVaultFiles(folder);
  return files.every((file) => file.sealed);
}

export async function enableVault(folder: NodeRow, salt: string, verifier: string, check: string) {
  await execute(
    `UPDATE nodes
     SET password_hash = NULL, vault_salt = ?, vault_verifier = ?, vault_check = ?, updated_at = NOW()
     WHERE id = ?`,
    [salt, verifier, check, folder.id],
  );
  await execute("DELETE FROM folder_unlocks WHERE folder_id = ?", [folder.id]);
  await execute("DELETE FROM device_unlocks WHERE folder_id = ?", [folder.id]);
  await revokeTreeSharing(folder);
}

export async function clearVault(folder: NodeRow) {
  await execute(
    `UPDATE nodes
     SET password_hash = NULL, vault_salt = NULL, vault_verifier = NULL, vault_check = NULL, updated_at = NOW()
     WHERE id = ?`,
    [folder.id],
  );
  await execute("DELETE FROM folder_unlocks WHERE folder_id = ?", [folder.id]);
  await execute("DELETE FROM device_unlocks WHERE folder_id = ?", [folder.id]);
}

export async function markContentSealed(nodeId: string, sealed: boolean, size: number, sha: string | null) {
  await execute(
    "UPDATE nodes SET content_sealed = ?, size = ?, content_sha = ?, updated_at = NOW() WHERE id = ?",
    [sealed ? 1 : 0, size, sha, nodeId],
  );
}

export async function descendantFileIds(folderId: string) {
  const rows = await query<RowDataPacket[]>("SELECT id, kind, parent_id FROM nodes WHERE parent_id = ?", [folderId]);
  const ids: string[] = [];
  for (const row of rows) {
    if (row.kind === "file") ids.push(String(row.id));
    else ids.push(...(await descendantFileIds(String(row.id))));
  }
  return ids;
}
