import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { configDir } from "./paths.mjs";

const LIMIT = 200;
const file = () => path.join(configDir(), "history.json");

export async function loadHistory(accountId = "") {
  try {
    const raw = JSON.parse(await readFile(file(), "utf8"));
    const items = Array.isArray(raw) ? raw : [];
    return accountId ? items.filter((item) => item.accountId === accountId) : items;
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }
}

export async function addHistory(entry) {
  const items = await loadHistory();
  items.unshift({
    at: new Date().toISOString(),
    accountId: entry.accountId,
    accountName: entry.accountName,
    action: entry.action,
    path: entry.path,
  });
  const counts = new Map();
  const next = [];
  for (const item of items) {
    const count = counts.get(item.accountId) || 0;
    if (count >= LIMIT) continue;
    counts.set(item.accountId, count + 1);
    next.push(item);
  }
  await mkdir(configDir(), { recursive: true, mode: 0o700 });
  await chmod(configDir(), 0o700);
  await writeFile(file(), JSON.stringify(next, null, 2), { mode: 0o600 });
  await chmod(file(), 0o600);
  return next;
}
