import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { configDir } from "./paths.mjs";

const file = () => path.join(configDir(), "accounts.json");

export async function loadAccounts() {
  try {
    const raw = JSON.parse(await readFile(file(), "utf8"));
    return Array.isArray(raw.accounts) ? raw.accounts : [];
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }
}

export async function saveAccounts(accounts) {
  await mkdir(configDir(), { recursive: true, mode: 0o700 });
  const body = JSON.stringify({ accounts }, null, 2);
  await writeFile(file(), body, { mode: 0o600 });
}
