import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, stat } from "node:fs/promises";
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

async function prepareMountpoint(folder) {
  if (process.platform !== "win32") await unmount(folder, true);
  try {
    await mkdir(folder, { recursive: true });
    await stat(folder);
  } catch {
    if (process.platform !== "win32") await unmount(folder, true);
    await mkdir(folder, { recursive: true });
    await stat(folder);
  }
}

export function createRuntime(log = () => {}, onSync = () => {}, onStatus = () => {}) {
  const running = new Map();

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
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 800);
        child.on("exit", () => {
          clearTimeout(timer);
          reject(new Error("mount_failed"));
        });
      });
    } catch (error) {
      child.kill();
      await unmount(account.folder, true);
      await server.close();
      throw error;
    }
    running.set(account.id, {
      mode: "drive",
      status: () => server.status(),
      stop: async () => {
        await server.drain();
        child.kill();
        await unmount(account.folder);
        await server.close();
      },
    });
    emitStatus();
    log(`${account.username}: unidade montada em ${account.folder}`);
  }

  return {
    status() {
      return [...running.entries()].map(([id, item]) => ({ id, mode: item.mode }));
    },
    syncStatus,
    async start(account) {
      if (running.has(account.id)) return;
      await protectCache();
      await applyAccountAccess(account);
      if (account.mode === "folder") await startFolder(account);
      else await startDrive(account);
    },
    async stop(id) {
      const item = running.get(id);
      if (!item) return;
      await item.stop();
      running.delete(id);
      emitStatus();
    },
    async stopAll() {
      for (const id of [...running.keys()]) await this.stop(id);
    },
  };
}
