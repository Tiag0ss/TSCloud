import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir } from "node:fs/promises";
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

function unmount(folder) {
  if (process.platform === "win32") return Promise.resolve();
  return new Promise((resolve) => {
    const child = spawn("fusermount3", ["-u", folder], { stdio: "ignore" });
    child.on("exit", () => resolve());
    child.on("error", () => {
      const fallback = spawn("fusermount", ["-u", folder], { stdio: "ignore" });
      fallback.on("exit", () => resolve());
      fallback.on("error", () => resolve());
    });
  });
}

export function createRuntime(log = () => {}, onSync = () => {}) {
  const running = new Map();

  async function startFolder(account) {
    await mkdir(account.folder, { recursive: true });
    let state = await loadState(account.folder);
    const tick = async () => {
      try {
        state = await syncOnce(account, account.folder, state, (event) => {
          onSync({
            ...event,
            accountId: account.id,
            accountName: account.name || account.username,
          });
        });
        log(`${account.username}: sincronizado`);
      } catch (error) {
        log(`${account.username}: ${error.message || error}`);
      }
    };
    await tick();
    const timer = setInterval(tick, 8000);
    running.set(account.id, {
      mode: "folder",
      stop: async () => clearInterval(timer),
    });
  }

  async function startDrive(account) {
    const helper = helperPath();
    if (!existsSync(helper)) throw new Error("missing_helper");
    await mkdir(account.folder, { recursive: true });
    const server = await startDriveServer(account, (event) => {
      onSync({
        ...event,
        accountId: account.id,
        accountName: account.name || account.username,
      });
    });
    const child = spawn(helper, [String(server.port), account.folder], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    child.stdin.end(`${server.token}\n`);
    let failed = "";
    child.stderr.on("data", (chunk) => {
      failed += chunk.toString("utf8");
    });
    await new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, 800);
      child.on("exit", (code) => {
        clearTimeout(timer);
        reject(new Error("mount_failed"));
      });
    });
    running.set(account.id, {
      mode: "drive",
      stop: async () => {
        child.kill();
        await unmount(account.folder);
        await server.close();
      },
    });
    log(`${account.username}: unidade montada em ${account.folder}`);
  }

  return {
    status() {
      return [...running.entries()].map(([id, item]) => ({ id, mode: item.mode }));
    },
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
    },
    async stopAll() {
      for (const id of [...running.keys()]) await this.stop(id);
    },
  };
}
