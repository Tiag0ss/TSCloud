import { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from "node:crypto";
import { chmod, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { RowDataPacket } from "mysql2";
import { dataDir, masterKeyPath, MAX_PASSWORD_LENGTH } from "./config";
import { query } from "./db";
import { json } from "./http";
import { errorMessage, logger } from "./logger";
import { deriveScrypt, SCRYPT_MAXMEM, SCRYPT_N, SCRYPT_P, SCRYPT_R } from "./password";

const WRAP_PREFIX = "tscloud-mk1";
const HEX_KEY = /^[0-9a-fA-F]{64}$/;

export type MasterKeyStatus = {
  setupRequired: boolean;
  locked: boolean;
  hasExistingData: boolean;
};

export class MasterKeyUnavailable extends Error {
  readonly code: "locked" | "setup_required";
  constructor(code: "locked" | "setup_required") {
    super(code);
    this.name = "MasterKeyUnavailable";
    this.code = code;
  }
}

type DiskFormat = "missing" | "legacy" | "wrapped";

type MasterKeyMemory = {
  initPromise: Promise<void> | null;
  diskFormat: DiskFormat;
  unlocked: Buffer | null;
  pending: Buffer | null;
};

const memory = globalThis as unknown as { tscloudMasterKey?: MasterKeyMemory };

function store() {
  memory.tscloudMasterKey ??= { initPromise: null, diskFormat: "missing", unlocked: null, pending: null };
  return memory.tscloudMasterKey;
}

export function parseMasterKeyHex(value: string) {
  const hex = value.trim();
  if (!HEX_KEY.test(hex)) return null;
  const key = Buffer.from(hex, "hex");
  return key.length === 32 ? key : null;
}

export function protectionPasswordOk(password: string) {
  return password.length >= 8 && password.length <= MAX_PASSWORD_LENGTH;
}

export async function wrapMasterKey(key: Buffer, password: string) {
  if (key.length !== 32) throw new Error("master key must be 32 bytes");
  if (!protectionPasswordOk(password)) throw new Error("password length");
  const salt = randomBytes(16);
  const derived = await deriveScrypt(password, salt, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM });
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", derived, iv);
  const enc = Buffer.concat([cipher.update(key), cipher.final()]);
  return [
    WRAP_PREFIX,
    "scrypt",
    String(SCRYPT_N),
    String(SCRYPT_R),
    String(SCRYPT_P),
    salt.toString("hex"),
    iv.toString("hex"),
    cipher.getAuthTag().toString("hex"),
    enc.toString("hex"),
  ].join("$");
}

export async function unwrapMasterKey(stored: string, password: string) {
  const parsed = parseWrapped(stored);
  if (!parsed || !protectionPasswordOk(password)) return null;
  try {
    const derived = await deriveScrypt(password, parsed.salt, {
      N: parsed.N,
      r: parsed.r,
      p: parsed.p,
      maxmem: SCRYPT_MAXMEM,
    });
    const decipher = createDecipheriv("aes-256-gcm", derived, parsed.iv);
    decipher.setAuthTag(parsed.tag);
    const key = Buffer.concat([decipher.update(parsed.data), decipher.final()]);
    return key.length === 32 ? key : null;
  } catch {
    return null;
  }
}

function parseWrapped(stored: string) {
  const parts = stored.trim().split("$");
  if (parts.length !== 9 || parts[0] !== WRAP_PREFIX || parts[1] !== "scrypt") return null;
  const N = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p) || N < 2 || r < 1 || p < 1) return null;
  try {
    const salt = Buffer.from(parts[5], "hex");
    const iv = Buffer.from(parts[6], "hex");
    const tag = Buffer.from(parts[7], "hex");
    const data = Buffer.from(parts[8], "hex");
    if (salt.length < 8 || iv.length !== 12 || tag.length !== 16 || data.length !== 32) return null;
    return { N, r, p, salt, iv, tag, data };
  } catch {
    return null;
  }
}

function detectFormat(raw: string): DiskFormat | "invalid" {
  const value = raw.trim();
  if (HEX_KEY.test(value)) return "legacy";
  if (value.startsWith(`${WRAP_PREFIX}$`)) return parseWrapped(value) ? "wrapped" : "invalid";
  return "invalid";
}

async function ensureKeyDir() {
  const dir = path.dirname(masterKeyPath());
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
}

async function readDisk() {
  await ensureKeyDir();
  try {
    const raw = (await readFile(masterKeyPath(), "utf8")).trim();
    await chmod(masterKeyPath(), 0o600);
    return raw;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

async function dataDirHasFiles(dir: string): Promise<boolean> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile()) return true;
      if (entry.isDirectory() && (await dataDirHasFiles(path.join(dir, entry.name)))) return true;
    }
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

export async function hasExistingInstallData() {
  const rows = await query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM nodes");
  if (Number(rows[0]?.n) > 0) return true;
  return dataDirHasFiles(dataDir());
}

export async function initMasterKey() {
  const state = store();
  state.initPromise ??= loadFromDisk();
  await state.initPromise;
}

async function loadFromDisk() {
  const state = store();
  const raw = await readDisk();
  if (raw === null) {
    state.diskFormat = "missing";
    state.unlocked = null;
    return;
  }
  const format = detectFormat(raw);
  if (format === "invalid") throw new Error("master key file is invalid");
  state.diskFormat = format;
  if (format === "legacy") {
    const key = parseMasterKeyHex(raw);
    if (!key) throw new Error("master key must be 32 bytes");
    state.unlocked = key;
    return;
  }
  state.unlocked = null;
}

export async function readMasterKeyStatus(): Promise<MasterKeyStatus> {
  await initMasterKey();
  const state = store();
  const setupRequired = state.diskFormat === "missing";
  const locked = state.diskFormat === "wrapped" && !state.unlocked;
  let hasExistingData = false;
  if (setupRequired) {
    try {
      hasExistingData = await hasExistingInstallData();
    } catch (error) {
      logger.error("install data check failed", { error: errorMessage(error) });
      hasExistingData = true;
    }
  }
  return { setupRequired, locked, hasExistingData };
}

export async function masterKeyBytes() {
  await initMasterKey();
  const state = store();
  if (state.unlocked) return state.unlocked;
  throw new MasterKeyUnavailable(state.diskFormat === "missing" ? "setup_required" : "locked");
}

export async function refuseIfMasterUnavailable() {
  const status = await readMasterKeyStatus();
  if (status.setupRequired) return json({ error: "setup_required" }, 503);
  if (status.locked) return json({ error: "locked" }, 503);
  return null;
}

export async function prepareInstall(mode: "generate" | "restore", restoreKey?: string) {
  await initMasterKey();
  const state = store();
  if (state.diskFormat !== "missing") return { error: "setup_closed" as const };
  if (mode === "generate") {
    if (await hasExistingInstallData()) return { error: "existing_data" as const };
    state.pending ??= randomBytes(32);
    return { masterKey: state.pending.toString("hex") };
  }
  const key = parseMasterKeyHex(restoreKey ?? "");
  if (!key) return { error: "invalid_key" as const };
  state.pending = key;
  return {};
}

export async function commitInstall(password: string, confirm: string, backupSaved: boolean, protect: boolean) {
  await initMasterKey();
  const state = store();
  if (state.diskFormat !== "missing") return { error: "setup_closed" as const };
  if (!state.pending) return { error: "invalid" as const };
  if (protect && (!protectionPasswordOk(password) || password !== confirm)) return { error: "invalid" as const };
  if (!backupSaved) return { error: "backup_required" as const };
  const stored = protect ? await wrapMasterKey(state.pending, password) : state.pending.toString("hex");
  await ensureKeyDir();
  try {
    await writeFile(masterKeyPath(), stored, { mode: 0o600, flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return { error: "setup_closed" as const };
    throw error;
  }
  await chmod(masterKeyPath(), 0o600);
  if (protect) {
    state.pending.fill(0);
    state.pending = null;
    state.unlocked = null;
    state.diskFormat = "wrapped";
  } else {
    state.unlocked = Buffer.from(state.pending);
    state.pending.fill(0);
    state.pending = null;
    state.diskFormat = "legacy";
  }
  state.initPromise = Promise.resolve();
  return { ok: true as const, locked: protect };
}

export async function unlockWithPassword(password: string) {
  await initMasterKey();
  const state = store();
  if (state.diskFormat === "missing") {
    state.initPromise = null;
    await initMasterKey();
  }
  if (store().diskFormat !== "wrapped") return { error: "not_locked" as const };
  const raw = await readDisk();
  if (!raw) return { error: "not_locked" as const };
  const key = await unwrapMasterKey(raw, password);
  if (!key) return { error: "invalid" as const };
  const current = store();
  if (current.unlocked) {
    const same = current.unlocked.length === key.length && timingSafeEqual(current.unlocked, key);
    key.fill(0);
    return same ? { ok: true as const } : { error: "invalid" as const };
  }
  current.unlocked = key;
  return { ok: true as const };
}
