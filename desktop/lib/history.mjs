import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { configDir } from "./paths.mjs";

const LIMIT = 200;
const file = () => path.join(configDir(), "history.json");
let chain = Promise.resolve();

function parseHistory(text) {
  try {
    const raw = JSON.parse(text);
    return { items: Array.isArray(raw) ? raw : [], repaired: false };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  for (let end = text.length - 1; end > 0; end -= 1) {
    if (text[end] !== "]") continue;
    try {
      const raw = JSON.parse(text.slice(0, end + 1));
      if (Array.isArray(raw)) return { items: raw, repaired: true };
    } catch {
      /* continua a recuar até encontrar um JSON válido */
    }
  }
  return { items: [], repaired: true };
}

async function readItems() {
  try {
    const parsed = parseHistory(await readFile(file(), "utf8"));
    if (parsed.repaired) await writeItems(parsed.items);
    return parsed.items;
  } catch (error) {
    if (error && error.code === "ENOENT") return [];
    throw error;
  }
}

async function writeItems(items) {
  await mkdir(configDir(), { recursive: true, mode: 0o700 });
  await chmod(configDir(), 0o700);
  const dest = file();
  const tmp = `${dest}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(items, null, 2), { mode: 0o600 });
  await chmod(tmp, 0o600);
  await rename(tmp, dest);
  await chmod(dest, 0o600);
}

function enqueue(task) {
  const run = chain.then(task, task);
  chain = run.then(() => undefined, () => undefined);
  return run;
}

export async function loadHistory(accountId = "") {
  return enqueue(async () => {
    const items = await readItems();
    return accountId ? items.filter((item) => item.accountId === accountId) : items;
  });
}

export async function addHistory(entry) {
  return enqueue(async () => {
    const items = await readItems();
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
    await writeItems(next);
    return next;
  });
}
