import { chmod, unlink } from "node:fs/promises";
import { createServer, type Socket } from "node:net";
import { masterUnlockPath } from "./config";
import { errorMessage, logger } from "./logger";
import { protectionPasswordOk, unlockWithPassword } from "./masterKey";

const MAX_LINE = 4096;
const FAIL_LIMIT = 8;
const WINDOW_MS = 15 * 60 * 1000;

type UnlockState = {
  started: boolean;
  failures: number;
  windowStart: number;
};

const state = globalThis as unknown as { tscloudUnlock?: UnlockState };

function unlockState() {
  state.tscloudUnlock ??= { started: false, failures: 0, windowStart: 0 };
  return state.tscloudUnlock;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tooManyUnlocks() {
  const current = unlockState();
  if (Date.now() - current.windowStart > WINDOW_MS) {
    current.failures = 0;
    current.windowStart = Date.now();
  }
  return current.failures >= FAIL_LIMIT;
}

async function noteUnlockFailure() {
  const current = unlockState();
  if (Date.now() - current.windowStart > WINDOW_MS) {
    current.failures = 0;
    current.windowStart = Date.now();
  }
  current.failures += 1;
  await delay(Math.min(400 * current.failures, 4000));
}

function clearUnlockFailures() {
  const current = unlockState();
  current.failures = 0;
  current.windowStart = Date.now();
}

function reply(socket: Socket, payload: unknown) {
  socket.end(`${JSON.stringify(payload)}\n`);
}

async function handleLine(socket: Socket, line: string) {
  let password = "";
  try {
    const parsed = JSON.parse(line) as { password?: unknown };
    password = typeof parsed.password === "string" ? parsed.password : "";
  } catch {
    reply(socket, { ok: false, error: "invalid" });
    return;
  }
  if (await tooManyUnlocks()) {
    reply(socket, { ok: false, error: "too_many" });
    return;
  }
  if (!protectionPasswordOk(password)) {
    await noteUnlockFailure();
    reply(socket, { ok: false, error: "invalid" });
    return;
  }
  const result = await unlockWithPassword(password);
  password = "";
  if ("error" in result) {
    if (result.error === "invalid") await noteUnlockFailure();
    reply(socket, { ok: false, error: result.error });
    return;
  }
  clearUnlockFailures();
  reply(socket, { ok: true });
}

function attach(socket: Socket) {
  let buf = "";
  socket.setEncoding("utf8");
  socket.on("data", (chunk) => {
    buf += chunk;
    if (buf.length > MAX_LINE) {
      socket.destroy();
      return;
    }
    const nl = buf.indexOf("\n");
    if (nl < 0) return;
    const line = buf.slice(0, nl).trim();
    buf = "";
    void handleLine(socket, line).catch((error) => {
      logger.error("unlock request failed", { error: errorMessage(error) });
      if (!socket.destroyed) reply(socket, { ok: false, error: "error" });
    });
  });
}

export async function startUnlockServer() {
  const current = unlockState();
  if (current.started) return;
  current.started = true;
  const listenPath = masterUnlockPath();
  if (process.platform !== "win32") {
    await unlink(listenPath).catch((error) => {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    });
  }
  const server = createServer(attach);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(listenPath, () => resolve());
  });
  if (process.platform !== "win32") await chmod(listenPath, 0o600);
}
