import { deriveVaultKeys, openVaultBytes, sealVaultBytes, sha256Hex, vaultCheckMatches } from "./vaultCrypto.mjs";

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
  return derived.encKey;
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
