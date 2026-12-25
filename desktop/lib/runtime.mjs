import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { applyAccountAccess } from "./access.mjs";
import { protectCache, startDriveServer } from "./drive.mjs";
import { loadState, syncOnce } from "./sync.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

export function helperPath() {
  const name = process.platform === "win32" ? "tscloud-drive.exe" : "tscloud-drive";
  const packaged = process.resourcesPath ? path.join(process.resourcesPath, name) : "";
  if (packaged && existsSync(packaged)) return packaged;
  return path.join(here, "..", "native", name);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function unmount(folder, lazy = false) {
  if (process.platform === "win32") return Promise.resolve();
  const flag = lazy ? "-uz" : "-u";
  return new Promise((resolve) => {
    const child = spawn("fusermount3", [flag, folder], { stdio: "ignore" });
    child.on("exit", () => resolve());
    child.on("error", () => {
      const fallback = spawn("fusermount", [flag, folder], { stdio: "ignore" });
      fallback.on("exit", () => resolve());
      fallback.on("error", () => resolve());
    });
  });
}

function mountTarget(folder) {
  return folder.replace(/\\/g, "\\134").replace(/ /g, "\\040");
}

async function folderMounted(folder) {
  if (process.platform === "win32") return false;
  try {
    const text = await readFile("/proc/mounts", "utf8");
    const target = mountTarget(folder);
    return text.split("\n").some((line) => {
      const parts = line.split(" ");
      return parts[1] === target && /fuse/i.test(parts[2] || "");
    });
  } catch {
    return false;
  }
}

async function folderReadable(folder) {
  try {
    await readdir(folder);
    return true;
  } catch {
    return false;
  }
}

async function prepareMountpoint(folder) {
  if (process.platform !== "win32") {
    const mounted = await folderMounted(folder);
    const readable = await folderReadable(folder);
    if (mounted || !readable) await unmount(folder, true);
  }
  for (let attempt = 0; attempt < 12; attempt += 1) {
    try {
      await mkdir(folder, { recursive: true });
      await stat(folder);
      if (await folderReadable(folder)) return;
    } catch {
      if (process.platform !== "win32") await unmount(folder, true);
    }
    await sleep(100);
  }
  throw new Error("mount_failed");
}

async function waitUntilMounted(folder, child, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("mount_failed");
    if ((await folderMounted(folder)) && (await folderReadable(folder))) return;
    await sleep(50);
  }
  throw new Error("mount_failed");
}

export function createRuntime(log = () => {}, onSync = () => {}, onStatus = () => {}) {
  const running = new Map();
  const starting = new Map();

  function emitStatus() {
    onStatus(syncStatus());
  }

  function syncStatus() {
    const accounts = [];
    for (const [id, item] of running) {
      const status = typeof item.status === "function" ? item.status() : { pending: 0, busy: false, error: false, items: [] };
      accounts.push({
        accountId: id,
        pending: status.pending || 0,
        busy: Boolean(status.busy),
        error: Boolean(status.error),
        items: (status.items || []).map((entry) => ({ ...entry, accountId: id })),
      });
    }
    const items = accounts.flatMap((item) => item.items);
    const pending = accounts.reduce((sum, item) => sum + item.pending, 0);
    return {
      pending,
      busy: accounts.some((item) => item.busy) || pending > 0,
      error: accounts.some((item) => item.error),
      accounts,
      items,
    };
  }

  async function startFolder(account) {
    await mkdir(account.folder, { recursive: true });
    let state = await loadState(account.folder);
    const folderStatus = { pending: 0, busy: false, error: false, items: [] };
    const tick = async () => {
      folderStatus.busy = true;
      folderStatus.error = false;
      emitStatus();
      try {
        state = await syncOnce(account, account.folder, state, (event) => {
          folderStatus.items = [
            {
              id: `${event.action}:${event.path}`,
              path: event.path,
              op: event.action,
              status: event.action === "conflict" ? "conflict" : "done",
              sent: 0,
              size: 0,
            },
            ...folderStatus.items,
          ].slice(0, 20);
          onSync({
            ...event,
            accountId: account.id,
            accountName: account.name || account.username,
          });
          emitStatus();
        });
        folderStatus.pending = 0;
        log(`${account.username}: sincronizado`);
      } catch (error) {
        folderStatus.error = true;
        folderStatus.pending = 1;
        log(`${account.username}: ${error.message || error}`);
      } finally {
        folderStatus.busy = false;
        emitStatus();
      }
    };
    await tick();
    const timer = setInterval(tick, 8000);
    running.set(account.id, {
      mode: "folder",
      status: () => folderStatus,
      stop: async () => clearInterval(timer),
    });
    emitStatus();
  }

  async function startDrive(account) {
    const helper = helperPath();
    if (!existsSync(helper)) throw new Error("missing_helper");
    await prepareMountpoint(account.folder);
    const server = await startDriveServer(
      account,
      (event) => {
        onSync({
          ...event,
          accountId: account.id,
          accountName: account.name || account.username,
        });
      },
      () => emitStatus(),
    );
    const child = spawn(helper, [String(server.port), account.folder], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdin.end(`${server.token}\n`);
    let failed = "";
    child.stderr.on("data", (chunk) => {
      failed += chunk.toString("utf8");
    });
    let stopping = false;
    try {
      await waitUntilMounted(account.folder, child);
    } catch (error) {
      stopping = true;
      child.kill();
      await unmount(account.folder, true);
      await server.close();
      throw error instanceof Error ? error : new Error("mount_failed");
    }
    const item = {
      mode: "drive",
      child,
      status: () => server.status(),
      stop: async () => {
        stopping = true;
        await server.drain();
        child.kill();
        await unmount(account.folder);
        await server.close();
      },
    };
    child.on("exit", () => {
      if (stopping) return;
      if (running.get(account.id) !== item) return;
      running.delete(account.id);
      void unmount(account.folder, true)
        .then(() => server.close())
        .finally(() => emitStatus());
    });
    running.set(account.id, item);
    emitStatus();
    log(`${account.username}: unidade montada em ${account.folder}`);
    if (failed) log(`${account.username}: ${failed.trim()}`);
  }

  async function startAccount(account) {
    if (account.mode !== "folder") await prepareMountpoint(account.folder);
    await protectCache();
    await applyAccountAccess(account);
    if (account.mode === "folder") await startFolder(account);
    else await startDrive(account);
  }

  return {
    status() {
      return [...running.entries()].map(([id, item]) => ({ id, mode: item.mode }));
    },
    starting() {
      return [...starting.keys()];
    },
    syncStatus,
    async start(account) {
      if (running.has(account.id)) return;
      const inflight = starting.get(account.id);
      if (inflight) return inflight;
      const task = startAccount(account);
      starting.set(account.id, task);
      emitStatus();
      try {
        await task;
      } finally {
        if (starting.get(account.id) === task) starting.delete(account.id);
        emitStatus();
      }
    },
    async stop(id) {
      const pending = starting.get(id);
      if (pending) {
        try {
          await pending;
        } catch {
          /* o arranque falhou; a paragem só precisa de limpar o que ficou activo */
        }
      }
      const item = running.get(id);
      if (!item) return;
      await item.stop();
      running.delete(id);
      emitStatus();
    },
    async stopAll() {
      for (const id of [...new Set([...starting.keys(), ...running.keys()])]) await this.stop(id);
    },
  };
}
