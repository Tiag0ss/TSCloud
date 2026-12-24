"use client";

import { postEncryptedAuth } from "@/lib/authCrypto";
import {
  deriveVaultKeys,
  fetchVaultFile,
  makeVaultCheck,
  newVaultSalt,
  openVaultBytes,
  readVaultKey,
  rememberVaultKey,
  sealVaultBytes,
  vaultCheckMatches,
} from "@/lib/vaultClient";

async function sha256Hex(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function listVaultFiles(folderId: string) {
  const res = await fetch(`/api/nodes/${folderId}/vault?files=1`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !Array.isArray(data.files)) throw new Error("vault_files");
  return data.files as { id: string; name: string; sealed: boolean }[];
}

async function replaceFile(folderId: string, file: { id: string; name: string }, bytes: Uint8Array, sealed: boolean) {
  const parentRes = await fetch(`/api/nodes/${file.id}`);
  const parentData = await parentRes.json().catch(() => ({}));
  const parentId = parentData.node?.parentId;
  if (!parentRes.ok || typeof parentId !== "string") throw new Error("parent");
  const plainSha = await sha256Hex(bytes);
  const query = new URLSearchParams({
    parentId,
    name: file.name,
    plainSize: String(bytes.length),
    plainSha,
  });
  if (sealed) query.set("sealed", "1");
  else query.set("rewrite", "1");
  const res = await fetch(`/api/files?${query.toString()}`, { method: "POST", body: bytes as BodyInit });
  if (!res.ok) throw new Error("rewrite");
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
}

async function sealFolderFiles(folderId: string, encKey: Uint8Array, vaultId: string) {
  const files = await listVaultFiles(folderId);
  for (const file of files) {
    const plain = file.sealed ? await fetchVaultFile(file.id, vaultId) : new Uint8Array(await (await fetch(`/api/files/${file.id}`)).arrayBuffer());
    const sealed = await sealVaultBytes(encKey, plain);
    await replaceFile(folderId, file, sealed, true);
  }
}

export async function protectVaultFolder(folderId: string, password: string) {
  const salt = newVaultSalt();
  const keys = await deriveVaultKeys(password, salt);
  await sealFolderFiles(folderId, keys.encKey, folderId);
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
      const sealed = new Uint8Array(await (await fetch(`/api/files/${file.id}`)).arrayBuffer());
      const plain = file.sealed || sealed[0] === 0x54 ? await openVaultBytes(currentKey, sealed) : sealed;
      await replaceFile(folderId, file, plain, false);
    }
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
    const sealed = new Uint8Array(await (await fetch(`/api/files/${file.id}`)).arrayBuffer());
    const plain = await openVaultBytes(currentKey, sealed);
    await replaceFile(folderId, file, await sealVaultBytes(keys.encKey, plain), true);
  }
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
  const query = new URLSearchParams({ parentId, name: file.name });
  let body: Uint8Array | File = file;
  if (vaultId) {
    const key = readVaultKey(vaultId);
    if (!key) throw new Error("locked");
    body = await sealVaultBytes(key, bytes);
    query.set("sealed", "1");
    query.set("plainSize", String(bytes.length));
    query.set("plainSha", await sha256Hex(bytes));
  }
  return fetch(`/api/files?${query.toString()}`, { method: "POST", body: body as BodyInit });
}
