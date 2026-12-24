import { lockProtectedFolder, snapshot, unlockProtectedFolder } from "./api.mjs";
import { forgetVaultKey, unlockVaultFolder } from "./vaultSession.mjs";

const sessions = new Map();

function accountSessions(accountId) {
  let items = sessions.get(accountId);
  if (!items) {
    items = new Map();
    sessions.set(accountId, items);
  }
  return items;
}

export function sessionItems(accountId) {
  return [...accountSessions(accountId).entries()].map(([id, password]) => ({ id, password }));
}

export function hasSessionAccess(accountId) {
  return (sessions.get(accountId)?.size || 0) > 0;
}

export function setSessionAccess(accountId, folderId, password) {
  accountSessions(accountId).set(folderId, password);
}

export function clearSessionAccess(accountId, folderId) {
  forgetVaultKey(accountId, folderId);
  const items = accountSessions(accountId);
  if (!items.size) sessions.delete(accountId);
}

export function clearAccountSessions(accountId) {
  sessions.delete(accountId);
}

export async function applyFolderAccess(account, extras = []) {
  const snap = await snapshot(account, 0);
  const folders = Array.isArray(snap.protected) ? snap.protected : [];
  const passwords = new Map();
  for (const item of account.folderUnlocks || []) {
    if (item?.id && item.password) passwords.set(item.id, item.password);
  }
  for (const item of extras) {
    if (item?.id && item.password && !passwords.has(item.id)) passwords.set(item.id, item.password);
  }
  for (const folder of folders) {
    const password = passwords.get(folder.id);
    if (!password) {
      if (folder.unlocked) await lockProtectedFolder(account, folder.id);
      continue;
    }
    try {
      await unlockVaultFolder(account, folder, password, unlockProtectedFolder);
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "bad_password") throw error;
      if (folder.unlocked) await lockProtectedFolder(account, folder.id);
    }
  }
  return folders;
}

export async function applyAccountAccess(account) {
  await applyFolderAccess(account, sessionItems(account.id));
  const snap = await snapshot(account, 0);
  return Array.isArray(snap.protected) ? snap.protected : [];
}

export async function releaseAccountSession(account) {
  const items = sessionItems(account.id);
  clearAccountSessions(account.id);
  for (const item of items) {
    try {
      await lockProtectedFolder(account, item.id);
    } catch {
      /* o próximo arranque volta a fechar o acesso temporário */
    }
  }
}
