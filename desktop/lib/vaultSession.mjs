import {
  deriveVaultKeys,
  openVaultBytes,
  openVaultName,
  sealVaultBytes,
  sealVaultName,
  sha256Hex,
  vaultCheckMatches,
  vaultNameHash,
} from "./vaultCrypto.mjs";

const keys = new Map();

function accountKeys(accountId) {
  let items = keys.get(accountId);
  if (!items) {
    items = new Map();
    keys.set(accountId, items);
  }
  return items;
}

export function rememberVaultKey(accountId, folderId, encKey) {
  accountKeys(accountId).set(folderId, encKey);
}

export function readVaultKey(accountId, folderId) {
  return keys.get(accountId)?.get(folderId) ?? null;
}

export function forgetVaultKey(accountId, folderId) {
  keys.get(accountId)?.delete(folderId);
}

export function vaultForPath(folders, rel) {
  const matches = (folders || [])
    .filter((folder) => folder.vault && folder.unlocked && (rel === folder.path || rel.startsWith(`${folder.path}/`)))
    .sort((a, b) => b.path.length - a.path.length);
  return matches[0] ?? null;
}

export async function unlockVaultFolder(account, folder, password, unlockProtectedFolder) {
  if (!folder.vault || !folder.salt || !folder.check) {
    await unlockProtectedFolder(account, folder.id, password);
    return null;
  }
  const derived = await deriveVaultKeys(password, folder.salt);
  if (!(await vaultCheckMatches(derived.encKey, folder.check))) throw new Error("bad_password");
  await unlockProtectedFolder(account, folder.id, password, { authKey: derived.authKey });
  rememberVaultKey(account.id, folder.id, derived.encKey);
  await sealMissingNames(account, folder.id, derived.encKey);
  return derived.encKey;
}

function vaultIdForNode(nodesById, folders, node) {
  let current = node;
  while (current) {
    const vault = (folders || []).find((folder) => folder.vault && folder.id === current.id);
    if (vault) return vault.id;
    if (!current.parentId) break;
    current = nodesById.get(current.parentId);
  }
  return null;
}

export function revealSnapshot(account, snap) {
  const nodes = Array.isArray(snap.nodes) ? snap.nodes : [];
  const byId = new Map(nodes.map((node) => [node.id, { ...node }]));
  for (const node of byId.values()) {
    if (!node.nameSealed || !node.nameEnc) continue;
    const vaultId = vaultIdForNode(byId, snap.protected, node);
    const key = vaultId ? readVaultKey(account.id, vaultId) : null;
    if (!key) {
      node.name = "";
      continue;
    }
    try {
      node.name = openVaultName(key, node.nameEnc);
    } catch {
      node.name = "";
    }
  }
  for (const node of byId.values()) {
    const parts = [];
    let current = node;
    while (current) {
      if (current.name) parts.unshift(current.name);
      if (!current.parentId) break;
      current = byId.get(current.parentId);
    }
    node.path = parts.join("/");
  }
  return { ...snap, nodes: [...byId.values()] };
}

async function sealMissingNames(account, folderId, encKey) {
  const { api } = await import("./api.mjs");
  const res = await api(account, `/api/nodes/${folderId}/vault?nodes=1`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.nodes)) return;
  const names = [];
  for (const node of data.nodes) {
    const plain = node.nameSealed && node.nameEnc ? openVaultName(encKey, node.nameEnc) : node.name;
    if (!plain) continue;
    names.push({
      id: node.id,
      sealedName: sealVaultName(encKey, plain),
      nameHash: vaultNameHash(encKey, node.parentId, plain),
    });
  }
  if (!names.length) return;
  await api(account, `/api/nodes/${folderId}/vault`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "seal-names", names }),
  });
}

export function openRemoteFile(accountId, folders, rel, downloaded) {
  if (!downloaded.sealed) return downloaded.buf;
  const vault = vaultForPath(folders, rel);
  const folderId = downloaded.vaultId || vault?.id;
  const key = folderId ? readVaultKey(accountId, folderId) : null;
  if (!key) throw new Error("locked");
  return openVaultBytes(key, downloaded.buf);
}

export function sealLocalFile(accountId, folders, rel, buf) {
  const vault = vaultForPath(folders, rel);
  if (!vault) return { buf, extra: {} };
  const key = readVaultKey(accountId, vault.id);
  if (!key) throw new Error("locked");
  return {
    buf: sealVaultBytes(key, buf),
    extra: { sealed: true, plainSize: buf.length, plainSha: sha256Hex(buf) },
  };
}

export function sealLocalName(accountId, folders, rel, parentId, name) {
  const vault = vaultForPath(folders, rel);
  if (!vault) return {};
  const key = readVaultKey(accountId, vault.id);
  if (!key) throw new Error("locked");
  return {
    parentId,
    sealedName: sealVaultName(key, name),
    nameHash: vaultNameHash(key, parentId, name),
    mime: "application/octet-stream",
  };
}
