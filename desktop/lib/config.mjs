import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { configDir } from "./paths.mjs";
import { openSecret, sealSecret, secretUsesPreferredStore } from "./secrets.mjs";

const file = () => path.join(configDir(), "accounts.json");

async function protectConfig() {
  const dir = configDir();
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
}

async function openUnlocks(stored) {
  const items = Array.isArray(stored) ? stored : [];
  const folderUnlocks = [];
  let migrate = false;
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id) continue;
    const opened = await openSecret(item.password);
    if (!opened.value) continue;
    if (opened.refresh || !(await secretUsesPreferredStore(item.password))) migrate = true;
    folderUnlocks.push({ id: item.id, password: opened.value });
  }
  return { folderUnlocks, migrate };
}

export async function loadAccounts() {
  try {
    const raw = JSON.parse(await readFile(file(), "utf8"));
    const stored = Array.isArray(raw.accounts) ? raw.accounts : [];
    const accounts = [];
    let migrate = false;
    for (const account of stored) {
      const opened = await openSecret(account.token);
      if (opened.refresh || !(await secretUsesPreferredStore(account.token))) migrate = true;
      const token = opened.value;
      const unlocks = await openUnlocks(account.folderUnlocks);
      if (unlocks.migrate) migrate = true;
      accounts.push({ ...account, token, folderUnlocks: unlocks.folderUnlocks });
    }
    await chmod(file(), 0o600);
    if (migrate) await saveAccounts(accounts);
    return accounts;
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }
}

export async function saveAccounts(accounts) {
  await protectConfig();
  const sealed = [];
  for (const account of accounts) {
    const folderUnlocks = [];
    for (const item of account.folderUnlocks || []) {
      if (!item?.id || !item.password) continue;
      folderUnlocks.push({ id: item.id, password: await sealSecret(item.password) });
    }
    sealed.push({ ...account, token: await sealSecret(account.token), folderUnlocks });
  }
  const body = JSON.stringify({ accounts: sealed }, null, 2);
  await writeFile(file(), body, { mode: 0o600 });
  await chmod(file(), 0o600);
}
