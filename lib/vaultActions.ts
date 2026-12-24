"use client";

import { postEncryptedAuth } from "@/lib/authCrypto";
import {
  deriveVaultKeys,
  fetchVaultFile,
  makeVaultCheck,
  newVaultSalt,
  openVaultBytes,
  openVaultName,
  readVaultKey,
  rememberVaultKey,
  sealVaultBytes,
  sealVaultName,
  vaultCheckMatches,
  vaultNameHash,
} from "@/lib/vaultClient";

async function sha256Hex(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

type VaultFile = {
  id: string;
  name: string;
  sealed: boolean;
  nameSealed: boolean;
  nameEnc: string | null;
  parentId: string | null;
};

type VaultNode = {
  id: string;
  parentId: string | null;
  kind: "folder" | "file";
  name: string;
  nameSealed: boolean;
  nameEnc: string | null;
};

async function listVaultFiles(folderId: string) {
  const res = await fetch(`/api/nodes/${folderId}/vault?files=1`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.files)) throw new Error("vault_files");
  return data.files as VaultFile[];
}

async function listVaultNodes(folderId: string) {
  const res = await fetch(`/api/nodes/${folderId}/vault?nodes=1`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.nodes)) throw new Error("vault_nodes");
  return data.nodes as VaultNode[];
}

async function plainFileName(file: VaultFile, key: Uint8Array) {
  if (file.nameSealed && file.nameEnc) return openVaultName(key, file.nameEnc);
  return file.name;
}

async function sealedFields(key: Uint8Array, parentId: string | null, name: string) {
  return {
    sealedName: await sealVaultName(key, name),
    nameHash: await vaultNameHash(key, parentId, name),
  };
}

async function replaceFile(file: VaultFile, name: string, bytes: Uint8Array, sealed: boolean, key: Uint8Array | null) {
  if (!file.parentId) throw new Error("parent");
  const plainSha = await sha256Hex(bytes);
  const query = new URLSearchParams({
    parentId: file.parentId,
    plainSize: String(bytes.length),
    plainSha,
  });
  if (sealed) query.set("sealed", "1");
  else query.set("rewrite", "1");
  if (key && file.parentId) {
    const fields = await sealedFields(key, file.parentId, name);
    query.set("sealedName", fields.sealedName);
    query.set("nameHash", fields.nameHash);
    query.set("mime", "application/octet-stream");
  } else {
    query.set("name", name);
  }
  const res = await fetch(`/api/files?${query.toString()}`, { method: "POST", body: bytes as BodyInit });
  if (!res.ok) throw new Error("rewrite");
}

async function postNames(folderId: string, action: "seal-names" | "unseal-names", names: Record<string, string>[]) {
  const res = await fetch(`/api/nodes/${folderId}/vault`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, names }),
  });
  if (!res.ok) throw new Error(action);
}

async function sealFolderNames(folderId: string, key: Uint8Array) {
  const nodes = await listVaultNodes(folderId);
  const names = [];
  for (const node of nodes) {
    const plain = node.nameSealed && node.nameEnc ? await openVaultName(key, node.nameEnc) : node.name;
    if (!plain) throw new Error("name");
    names.push({
      id: node.id,
      sealedName: await sealVaultName(key, plain),
      nameHash: await vaultNameHash(key, node.parentId, plain),
    });
  }
  if (names.length) await postNames(folderId, "seal-names", names);
}

async function unsealFolderNames(folderId: string, key: Uint8Array) {
  const nodes = await listVaultNodes(folderId);
  const names = [];
  for (const node of nodes) {
    const plain = node.nameSealed && node.nameEnc ? await openVaultName(key, node.nameEnc) : node.name;
    if (!plain) continue;
    names.push({ id: node.id, name: plain });
  }
  if (names.length) await postNames(folderId, "unseal-names", names);
}

export async function readVaultStatus(folderId: string) {
  const res = await fetch(`/api/nodes/${folderId}/vault`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error("vault");
  return data as {
    protected: boolean;
    legacy: boolean;
    vault: boolean;
    salt: string | null;
    check: string | null;
    locked: boolean;
  };
}

export async function unlockVaultFolder(folderId: string, password: string) {
  const status = await readVaultStatus(folderId);
  if (status.legacy) {
    const unlocked = await postEncryptedAuth(`/api/nodes/${folderId}`, { unlock: password }, { method: "PATCH" });
    if (!unlocked.ok) throw new Error(unlocked.status === 429 ? "too_many" : "bad_password");
    await migrateLegacyFolder(folderId, password);
    return;
  }
  if (!status.vault || !status.salt || !status.check) throw new Error("not_protected");
  const keys = await deriveVaultKeys(password, status.salt);
  if (!(await vaultCheckMatches(keys.encKey, status.check))) throw new Error("bad_password");
  const unlocked = await postEncryptedAuth(`/api/nodes/${folderId}`, { unlockAuth: keys.authKey }, { method: "PATCH" });
  if (!unlocked.ok) throw new Error(unlocked.status === 429 ? "too_many" : "bad_password");
  rememberVaultKey(folderId, keys.encKey);
  await sealFolderNames(folderId, keys.encKey);
}

async function sealFolderFiles(folderId: string, encKey: Uint8Array, vaultId: string) {
  const files = await listVaultFiles(folderId);
  for (const file of files) {
    const name = await plainFileName(file, encKey);
    const plain = file.sealed ? await fetchVaultFile(file.id, vaultId) : new Uint8Array(await (await fetch(`/api/files/${file.id}`)).arrayBuffer());
    const sealed = await sealVaultBytes(encKey, plain);
    await replaceFile(file, name, sealed, true, null);
  }
}

export async function protectVaultFolder(folderId: string, password: string) {
  const salt = newVaultSalt();
  const keys = await deriveVaultKeys(password, salt);
  await sealFolderFiles(folderId, keys.encKey, folderId);
  await sealFolderNames(folderId, keys.encKey);
  const check = await makeVaultCheck(keys.encKey);
  const verifier = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keys.authKey)))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const res = await fetch(`/api/nodes/${folderId}/vault`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "protect", salt, verifier, check, authKey: keys.authKey }),
  });
  if (!res.ok) throw new Error("protect");
  rememberVaultKey(folderId, keys.encKey);
}

export async function migrateLegacyFolder(folderId: string, password: string) {
  await protectVaultFolder(folderId, password);
}

export async function rekeyVaultFolder(folderId: string, currentPassword: string, nextPassword: string | null) {
  const status = await readVaultStatus(folderId);
  if (status.legacy) {
    const unlocked = await postEncryptedAuth(`/api/nodes/${folderId}`, { unlock: currentPassword }, { method: "PATCH" });
    if (!unlocked.ok) throw new Error("bad_password");
    await migrateLegacyFolder(folderId, currentPassword);
  } else {
    await unlockVaultFolder(folderId, currentPassword);
  }
  const files = await listVaultFiles(folderId);
  const currentKey = readVaultKey(folderId);
  if (!currentKey) throw new Error("locked");
  if (!nextPassword) {
    for (const file of files) {
      const name = await plainFileName(file, currentKey);
      const sealed = new Uint8Array(await (await fetch(`/api/files/${file.id}`)).arrayBuffer());
      const plain = file.sealed || sealed[0] === 0x54 ? await openVaultBytes(currentKey, sealed) : sealed;
      await replaceFile(file, name, plain, false, currentKey);
    }
    await unsealFolderNames(folderId, currentKey);
    const res = await fetch(`/api/nodes/${folderId}/vault`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "unprotect" }),
    });
    if (!res.ok) throw new Error("unprotect");
    return;
  }
  const salt = newVaultSalt();
  const keys = await deriveVaultKeys(nextPassword, salt);
  for (const file of files) {
    const name = await plainFileName(file, currentKey);
    const sealed = new Uint8Array(await (await fetch(`/api/files/${file.id}`)).arrayBuffer());
    const plain = await openVaultBytes(currentKey, sealed);
    await replaceFile(file, name, await sealVaultBytes(keys.encKey, plain), true, keys.encKey);
  }
  await sealFolderNames(folderId, keys.encKey);
  const check = await makeVaultCheck(keys.encKey);
  const verifier = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keys.authKey)))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const res = await fetch(`/api/nodes/${folderId}/vault`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "rekey", salt, verifier, check, authKey: keys.authKey }),
  });
  if (!res.ok) throw new Error("rekey");
  rememberVaultKey(folderId, keys.encKey);
}

export async function uploadVaultAware(parentId: string, file: File, vaultId: string | null) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const query = new URLSearchParams({ parentId });
  let body: Uint8Array | File = file;
  if (vaultId) {
    const key = readVaultKey(vaultId);
    if (!key) throw new Error("locked");
    body = await sealVaultBytes(key, bytes);
    const fields = await sealedFields(key, parentId, file.name);
    query.set("sealed", "1");
    query.set("plainSize", String(bytes.length));
    query.set("plainSha", await sha256Hex(bytes));
    query.set("sealedName", fields.sealedName);
    query.set("nameHash", fields.nameHash);
    query.set("mime", file.type || "application/octet-stream");
  } else {
    query.set("name", file.name);
  }
  return fetch(`/api/files?${query.toString()}`, { method: "POST", body: body as BodyInit });
}

export async function createVaultFolder(parentId: string, name: string, vaultId: string | null) {
  if (!vaultId) {
    return fetch("/api/nodes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ parentId, name }),
    });
  }
  const key = readVaultKey(vaultId);
  if (!key) throw new Error("locked");
  const fields = await sealedFields(key, parentId, name);
  return fetch("/api/nodes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ parentId, sealedName: fields.sealedName, nameHash: fields.nameHash }),
  });
}

export async function renameVaultNode(node: { id: string; parentId: string | null; nameSealed?: boolean }, name: string, vaultId: string | null) {
  if (!node.nameSealed) {
    return fetch(`/api/nodes/${node.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name }),
    });
  }
  if (!vaultId || !node.parentId) throw new Error("locked");
  const key = readVaultKey(vaultId);
  if (!key) throw new Error("locked");
  const fields = await sealedFields(key, node.parentId, name);
  return fetch(`/api/nodes/${node.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sealedName: fields.sealedName, nameHash: fields.nameHash }),
  });
}

export async function moveVaultNode(
  node: { id: string; name: string; nameSealed?: boolean; nameEnc?: string | null },
  parentId: string,
  vaultId: string | null,
) {
  const body: Record<string, string> = { parentId };
  if (node.nameSealed) {
    if (!vaultId) throw new Error("locked");
    const key = readVaultKey(vaultId);
    if (!key) throw new Error("locked");
    const plain = node.name || (node.nameEnc ? await openVaultName(key, node.nameEnc) : "");
    if (!plain) throw new Error("locked");
    body.nameHash = await vaultNameHash(key, parentId, plain);
  }
  return fetch(`/api/nodes/${node.id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export async function restoreVaultNode(node: { id: string; parentId: string | null; name: string; nameSealed?: boolean; nameEnc?: string | null }) {
  const body: Record<string, string> = {};
  if (node.nameSealed) {
    const { revealStoredVaultName, vaultNameHash: hashName } = await import("@/lib/vaultClient");
    const revealed = await revealStoredVaultName(node);
    if (!revealed.name) throw new Error("locked");
    for (const vaultId of (await import("@/lib/vaultClient")).storedVaultIds()) {
      const key = readVaultKey(vaultId);
      if (!key) continue;
      try {
        if (node.nameEnc && (await openVaultName(key, node.nameEnc)) === revealed.name) {
          body.nameHash = await hashName(key, node.parentId, revealed.name);
          break;
        }
      } catch {
        continue;
      }
    }
    if (!body.nameHash) throw new Error("locked");
  }
  return fetch(`/api/trash/${node.id}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
