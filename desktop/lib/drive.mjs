import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { chmod, mkdir, open, readdir, readFile, rename, rm, stat, truncate, utimes, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { deleteNode, downloadFile, makeFolder, renameNode, snapshot, uploadFile } from "./api.mjs";
import { applyJournal, dropGoneNodes, journalCount, loadJournal, remapJournal, retainLocalNodes, saveJournal } from "./driveJournal.mjs";
import { decodeRequest, encodeOk, encodeResponse, statusFromError, takeFrame } from "./driveProto.mjs";
import { cacheRoot, normalizeRel, underSkipped } from "./paths.mjs";
import { openRemoteFile, sealLocalFile, sealLocalName } from "./vaultSession.mjs";

const QUEUE_LIMIT = 3;
const RETRY_MS = 4000;
const MAX_ATTEMPTS = 3;
const PERMANENT_ERRORS = new Set([
  "too_large",
  "quota",
  "bad_name",
  "exists",
  "not_folder",
  "vault_required",
  "locked",
  "chunk_unsupported",
  "not_found",
  "credentials",
  "forbidden",
]);

function sha(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function tokenMatches(given, expected) {
  const left = Buffer.from(String(given || ""));
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function chmodTree(dir) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  let entries = [];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await chmodTree(full);
    else {
      try {
        await chmod(full, 0o600);
      } catch {
        /* o ficheiro pode ter sido removido entretanto */
      }
    }
  }
}

export async function protectCache() {
  await chmodTree(cacheRoot());
}

function parentOf(rel) {
  const index = rel.lastIndexOf("/");
  return index === -1 ? "" : rel.slice(0, index);
}

function baseOf(rel) {
  const index = rel.lastIndexOf("/");
  return index === -1 ? rel : rel.slice(index + 1);
}

function under(rel, root) {
  return rel === root || rel.startsWith(`${root}/`);
}

function rewrite(rel, from, to) {
  if (rel === from) return to;
  if (rel.startsWith(`${from}/`)) return `${to}${rel.slice(from.length)}`;
  return rel;
}

const BROWSE_READERS = new Set([
  "thunar",
  "nautilus",
  "nemo",
  "dolphin",
  "pcmanfm",
  "pcmanfm-qt",
  "caja",
  "tumbler",
  "tumblerd",
  "ffmpegthumbnailer",
  "gdk-pixbuf-thumbnailer",
  "gnome-sushi",
  "sushi",
  "gvfsd",
  "gvfsd-metadata",
  "tracker-miner-fs-3",
  "localsearch-3",
]);

function browseRead(pid) {
  const id = Number(pid);
  if (!Number.isInteger(id) || id <= 0) return false;
  try {
    const name = readFileSync(`/proc/${id}/comm`, "utf8").trim();
    return BROWSE_READERS.has(name);
  } catch {
    return false;
  }
}

function nodeMtime(node) {
  if (typeof node?.mtime === "number" && node.mtime > 0) return node.mtime;
  return Date.parse(node?.updatedAt) || Date.now();
}

export function createDrive(account, onSync = () => {}, onStatus = () => {}) {
  const state = {
    nodes: new Map(),
    skipped: [],
    protected: [],
    rootId: null,
    cache: new Map(),
    dirty: new Map(),
  };
  let journal = { uploads: {}, folders: [], deletes: [], moves: [] };
  let cacheReady = false;
  const handles = new Map();
  const parents = new Set();
  const busy = new Set();
  const jobs = new Map();
  const recent = [];
  let pumping = false;
  let stopped = false;
  let retryTimer = null;
  let uploadReadyAt = 0;
  let uploadTimer = null;
  let treeGen = 0;
  let refreshChain = Promise.resolve();
  const gone = new Set();
  const cooling = new Map();
  const held = new Set();
  const attempts = new Map();

  function emitStatus() {
    onStatus(syncStatus());
  }

  function coolingNow(key) {
    return (cooling.get(key) || 0) > Date.now();
  }

  function heldNow(key) {
    return Boolean(key) && held.has(key);
  }

  function blocked(key) {
    return coolingNow(key) || heldNow(key);
  }

  function markCooling(key) {
    if (key) cooling.set(key, Date.now() + RETRY_MS);
  }

  function clearHold(key) {
    if (!key) return;
    held.delete(key);
    attempts.delete(key);
    cooling.delete(key);
  }

  function opError(error, fallback) {
    if (error instanceof TypeError) {
      const cause = error.cause;
      const code = cause && typeof cause === "object" && "code" in cause ? String(cause.code || "") : "";
      return code ? `fetch_failed:${code}` : "fetch_failed";
    }
    if (error instanceof Error && error.message) return error.message;
    return fallback;
  }

  function holdFailure(key, code) {
    if (!key) return false;
    if (PERMANENT_ERRORS.has(code)) {
      held.add(key);
      return true;
    }
    const next = (attempts.get(key) || 0) + 1;
    attempts.set(key, next);
    if (next >= MAX_ATTEMPTS) {
      held.add(key);
      return true;
    }
    return false;
  }

  function syncStatus() {
    const active = [...jobs.values()];
    const pending = journalCount(journal);
    const failed = recent.filter((item) => item.status === "error");
    const waiting = [];
    for (const folder of journal.folders) {
      if (!jobs.has(`mkdir:${folder}`) && !heldNow(folder)) waiting.push({ id: `wait:mkdir:${folder}`, path: folder, op: "mkdir", status: "waiting", sent: 0, size: 0 });
    }
    for (const item of journal.deletes) {
      if (!jobs.has(`delete:${item.path}`) && !heldNow(item.path)) waiting.push({ id: `wait:delete:${item.path}`, path: item.path, op: "delete", status: "waiting", sent: 0, size: 0 });
    }
    for (const item of journal.moves) {
      if (!jobs.has(`rename:${item.from}`) && !heldNow(item.from)) waiting.push({ id: `wait:rename:${item.from}`, path: item.to, op: "rename", status: "waiting", sent: 0, size: 0 });
    }
    for (const [rel, meta] of Object.entries(journal.uploads)) {
      if (!jobs.has(`upload:${rel}`) && !heldNow(rel)) waiting.push({ id: `wait:upload:${rel}`, path: rel, op: "upload", status: "waiting", sent: 0, size: Number(meta.size) || 0 });
    }
    return {
      accountId: account.id,
      pending,
      busy: active.length > 0 || waiting.length > 0,
      error: active.some((item) => item.status === "error") || failed.length > 0,
      items: [...failed, ...active, ...waiting].slice(0, 80),
    };
  }

  function rememberJob(item) {
    jobs.set(item.id, item);
    emitStatus();
  }

  function finishJob(id, status, extra = {}) {
    const current = jobs.get(id);
    jobs.delete(id);
    if (current) {
      for (let index = recent.length - 1; index >= 0; index -= 1) {
        if (recent[index].id === id || (recent[index].path === current.path && recent[index].op === current.op)) recent.splice(index, 1);
      }
      if (status !== "done") {
        recent.unshift({ ...current, ...extra, status, sent: extra.sent ?? current.size ?? current.sent });
        if (recent.length > 20) recent.pop();
      }
    }
    emitStatus();
  }

  async function persistJournal() {
    await ensureAccountCache();
    await saveJournal(account.id, journal);
    emitStatus();
  }

  function markLocal() {
    treeGen += 1;
  }

  function markGone(rel) {
    gone.add(rel);
    markLocal();
  }

  function markPresent(rel) {
    for (const item of [...gone]) {
      if (under(rel, item) || under(item, rel)) gone.delete(item);
    }
  }

  async function refreshNow() {
    const gen = treeGen;
    const snap = await snapshot(account, 0);
    const previous = state.nodes;
    const nodes = new Map();
    for (const node of snap.nodes || []) {
      nodes.set(node.path, { ...node, mtime: Date.parse(node.updatedAt) || Date.now() });
    }
    const next = applyJournal(nodes, journal, previous);
    const stale = gen !== treeGen;
    retainLocalNodes(next, previous, journal, stale);
    dropGoneNodes(next, gone);
    if (!stale) {
      for (const rel of [...gone]) {
        if (![...next.keys()].some((key) => under(key, rel))) gone.delete(rel);
      }
    }
    state.nodes = next;
    for (const [rel, node] of state.nodes) {
      const local = previous.get(rel);
      if (local?.mtime && (state.dirty.has(rel) || journal.uploads[rel])) node.mtime = local.mtime;
    }
    state.skipped = (snap.skipped || []).map((item) => item.path).filter(Boolean);
    state.protected = Array.isArray(snap.protected) ? snap.protected : [];
    state.rootId = snap.rootId;
    if (!stopped && journalCount(journal) > 0) kick();
  }

  function refresh() {
    const run = refreshChain.then(refreshNow, refreshNow);
    refreshChain = run.then(() => undefined, () => undefined);
    return run;
  }

  function hidden(rel) {
    return underSkipped(rel, state.skipped);
  }

  function cachePath(rel) {
    return path.join(cacheRoot(), account.id, rel);
  }

  async function ensureAccountCache() {
    if (cacheReady) return;
    await mkdir(path.join(cacheRoot(), account.id), { recursive: true, mode: 0o700 });
    cacheReady = true;
  }

  async function ensureParent(file) {
    const dir = path.dirname(file);
    if (parents.has(dir)) return;
    await ensureAccountCache();
    await mkdir(dir, { recursive: true, mode: 0o700 });
    parents.add(dir);
  }

  async function closeHandle(rel) {
    const handle = handles.get(rel);
    if (!handle) return;
    handles.delete(rel);
    await handle.close();
  }

  async function closeTree(rel) {
    for (const key of [...handles.keys()]) {
      if (under(key, rel)) await closeHandle(key);
    }
  }

  async function writeCache(rel, buf) {
    const file = cachePath(rel);
    await closeHandle(rel);
    await ensureParent(file);
    await writeFile(file, buf, { mode: 0o600 });
  }

  async function fileHandle(rel) {
    const existing = handles.get(rel);
    if (existing) return existing;
    const file = cachePath(rel);
    await ensureParent(file);
    const handle = await open(file, "r+");
    handles.set(rel, handle);
    return handle;
  }

  async function persistChunk(rel, chunk, offset, size) {
    const handle = await fileHandle(rel);
    if (chunk.length) await handle.write(chunk, 0, chunk.length, offset);
    await handle.truncate(size);
  }

  async function diskSlice(rel, offset, size) {
    const handle = handles.get(rel) || (await open(cachePath(rel), "r"));
    const owned = !handles.has(rel);
    try {
      const buf = Buffer.alloc(size);
      const { bytesRead } = await handle.read(buf, 0, size, offset);
      return buf.subarray(0, bytesRead);
    } finally {
      if (owned) await handle.close();
    }
  }

  async function stampCache(rel, mtime) {
    const when = new Date(mtime);
    try {
      await utimes(cachePath(rel), when, when);
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
  }

  function dirtySize(rel) {
    return state.dirty.get(rel)?.size ?? 0;
  }

  async function ensureDirty(rel) {
    if (state.dirty.has(rel)) return;
    const node = state.nodes.get(rel);
    if (node && node.kind !== "file") throw Object.assign(new Error("EISDIR"), { code: "EISDIR" });
    if (node?.kind === "file" && node.id && !state.cache.get(rel)?.buf) {
      await fileBytes(rel);
    }
    const current = state.cache.get(rel)?.buf ?? (await readFile(cachePath(rel)).catch(() => Buffer.alloc(0)));
    await writeCache(rel, current);
    state.dirty.set(rel, { size: current.length });
    state.cache.delete(rel);
    await fileHandle(rel);
  }

  async function fileBytes(rel, announce = true) {
    const node = state.nodes.get(rel);
    if (!node || node.kind !== "file") throw Object.assign(new Error("missing"), { code: "ENOENT" });
    if (state.dirty.has(rel)) return readFile(cachePath(rel));
    const cached = state.cache.get(rel);
    if (cached && cached.version === node.version && cached.buf) return cached.buf;
    if (cached && cached.version === node.version) {
      const buf = await readFile(cachePath(rel));
      state.cache.set(rel, { version: node.version, buf });
      return buf;
    }
    try {
      const info = await stat(cachePath(rel));
      if (info.size === node.size) {
        const buf = await readFile(cachePath(rel));
        state.cache.set(rel, { version: node.version, buf });
        return buf;
      }
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
    const downloaded = await downloadFile(account, node.id);
    const buf = openRemoteFile(account.id, state.protected, rel, downloaded);
    await writeCache(rel, buf);
    await stampCache(rel, nodeMtime(node));
    state.cache.set(rel, { version: node.version, buf });
    if (announce) onSync({ action: "download", path: rel });
    return buf;
  }

  async function readSlice(rel, offset, size, announce) {
    if (state.dirty.has(rel)) return diskSlice(rel, offset, size);
    const node = state.nodes.get(rel);
    if (!node || node.kind !== "file") throw Object.assign(new Error("missing"), { code: "ENOENT" });
    const cached = state.cache.get(rel);
    if (cached && cached.version === node.version && cached.buf) {
      return cached.buf.subarray(offset, offset + size);
    }
    try {
      const info = await stat(cachePath(rel));
      if (info.size === node.size) return diskSlice(rel, offset, size);
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
    const buf = await fileBytes(rel, announce);
    return buf.subarray(offset, offset + size);
  }

  function rememberNode(rel, node, size, mtime) {
    const stamp = mtime ?? nodeMtime(node);
    markPresent(rel);
    markLocal();
    state.nodes.set(rel, {
      id: node?.id || "",
      path: rel,
      kind: node?.kind || "file",
      size: node?.size ?? size,
      version: node?.version ?? 0,
      updatedAt: node?.updatedAt || new Date(stamp).toISOString(),
      mtime: stamp,
      nameSealed: node?.nameSealed,
    });
  }

  async function queueUpload(rel) {
    const node = state.nodes.get(rel);
    const size = state.dirty.get(rel)?.size ?? node?.size ?? 0;
    const mtime = nodeMtime(node);
    journal.uploads[rel] = {
      size,
      baseVersion: node?.id ? node.version ?? 0 : 0,
      mtime,
    };
    state.dirty.set(rel, { size });
    clearHold(rel);
    await persistJournal();
    kickUploads();
  }

  async function localFlush(rel) {
    if (!state.dirty.has(rel) && !journal.uploads[rel]) return;
    const file = cachePath(rel);
    const handle = handles.get(rel);
    if (handle) await handle.sync();
    await closeHandle(rel);
    const info = await stat(file);
    const node = state.nodes.get(rel);
    const mtime = nodeMtime(node) || info.mtimeMs;
    rememberNode(rel, node, info.size, mtime);
    await stampCache(rel, mtime);
    await queueUpload(rel);
  }

  function pathBusy(rel) {
    for (const item of busy) {
      if (under(rel, item) || under(item, rel)) return true;
    }
    return false;
  }

  function nextOp() {
    const folders = [...journal.folders].sort((a, b) => a.split("/").length - b.split("/").length);
    for (const folder of folders) {
      if (!pathBusy(folder) && !blocked(folder)) return { kind: "mkdir", path: folder };
    }
    for (const item of journal.deletes) {
      if (!pathBusy(item.path) && !blocked(item.path)) return { kind: "delete", ...item };
    }
    for (const item of journal.moves) {
      if (!pathBusy(item.from) && !pathBusy(item.to) && !blocked(item.from)) return { kind: "rename", ...item };
    }
    if (Date.now() >= uploadReadyAt) {
      for (const [rel, meta] of Object.entries(journal.uploads)) {
        if (!pathBusy(rel) && !blocked(rel)) return { kind: "upload", path: rel, ...meta };
      }
    }
    return null;
  }

  async function runMkdir(op) {
    const parent = parentOf(op.path);
    const parentId = parent ? state.nodes.get(parent)?.id : state.rootId;
    if (!parentId) throw new Error("mkdir");
    const data = await makeFolder(account, op.path, sealLocalName(account.id, state.protected, op.path, parentId, baseOf(op.path)));
    journal.folders = journal.folders.filter((item) => item !== op.path);
    if (data?.node) rememberNode(op.path, { ...data.node, kind: "folder" }, 0, nodeMtime(state.nodes.get(op.path)));
    await persistJournal();
  }

  async function runDelete(op) {
    if (op.id) await deleteNode(account, op.id);
    journal.deletes = journal.deletes.filter((item) => item.path !== op.path);
    await persistJournal();
    onSync({ action: "delete", path: op.path });
  }

  async function runRename(op) {
    const node = state.nodes.get(op.to);
    if (!op.id && !node?.id) {
      journal.moves = journal.moves.filter((item) => !(item.from === op.from && item.to === op.to));
      await persistJournal();
      return;
    }
    const destParent = parentOf(op.to);
    const destName = baseOf(op.to);
    const parentId = destParent ? state.nodes.get(destParent)?.id : state.rootId;
    if (destParent && !parentId) throw new Error("rename");
    const current = node || state.nodes.get(op.from);
    if (!current) throw new Error("rename");
    const sameParent = parentOf(op.from) === destParent;
    const extra = current?.nameSealed
      ? sealLocalName(account.id, state.protected, op.to, parentId, destName)
      : {};
    await renameNode(
      account,
      op.id || current.id,
      current?.nameSealed ? "" : destName,
      sameParent ? undefined : parentId,
      current?.nameSealed ? { sealedName: extra.sealedName, nameHash: extra.nameHash } : {},
    );
    if (!sameParent && baseOf(op.from) !== destName) {
      await renameNode(
        account,
        op.id || current.id,
        current?.nameSealed ? "" : destName,
        undefined,
        current?.nameSealed ? { sealedName: extra.sealedName, nameHash: extra.nameHash } : {},
      );
    }
    journal.moves = journal.moves.filter((item) => !(item.from === op.from && item.to === op.to));
    await persistJournal();
  }

  async function runUpload(op) {
    const rel = op.path;
    const file = cachePath(rel);
    const info = await stat(file);
    const node = state.nodes.get(rel);
    const vault = sealLocalName(account.id, state.protected, rel, null, baseOf(rel));
    const parent = parentOf(rel);
    let parentId = parent ? state.nodes.get(parent)?.id : state.rootId;
    const mtime = Number(op.mtime) || nodeMtime(node);
    const jobId = `upload:${rel}`;
    rememberJob({
      id: jobId,
      path: rel,
      op: "upload",
      status: "running",
      sent: 0,
      size: info.size,
    });
    if (!parentId) {
      await refresh();
      parentId = parent ? state.nodes.get(parent)?.id : state.rootId;
    }
    if (!parentId) throw new Error("upload");
    const nameExtra = sealLocalName(account.id, state.protected, rel, parentId, baseOf(rel));
    let data;
    if (vault.sealedName) {
      const buf = await readFile(file);
      const sealed = sealLocalFile(account.id, state.protected, rel, buf);
      data = await uploadFile(account, rel, sealed.buf, node?.id ? node.version ?? 0 : 0, {
        ...sealed.extra,
        ...nameExtra,
        mtime,
      });
      state.cache.set(rel, { version: data.node?.version ?? node?.version ?? 0, buf });
    } else {
      const buf = await readFile(file);
      data = await uploadFile(account, rel, buf, node?.id ? node.version ?? 0 : 0, {
        ...nameExtra,
        size: info.size,
        mtime,
      });
      const job = jobs.get(jobId);
      if (job) {
        job.sent = info.size;
        emitStatus();
      }
      state.cache.set(rel, { version: data.node?.version ?? node?.version ?? 0, buf: null });
    }
    if (data.conflict) onSync({ action: "conflict", path: data.node?.name || rel });
    const gone = !state.nodes.has(rel) && !journal.uploads[rel];
    if (gone) {
      if (data.node?.id) journal.deletes.push({ path: rel, id: data.node.id });
      await persistJournal();
      finishJob(jobId, data.conflict ? "conflict" : "done", { sent: info.size });
      return;
    }
    const latest = journal.uploads[rel];
    if (!latest || (latest.size === info.size && latest.mtime === mtime)) {
      delete journal.uploads[rel];
      state.dirty.delete(rel);
    }
    await persistJournal();
    onSync({ action: "upload", path: rel });
    rememberNode(rel, data.node, info.size, mtime);
    await stampCache(rel, mtime);
    finishJob(jobId, data.conflict ? "conflict" : "done", { sent: info.size });
  }

  async function runOp(op) {
    const id = `${op.kind}:${op.path || op.from}`;
    if (op.kind !== "upload") {
      rememberJob({
        id,
        path: op.path || op.to,
        op: op.kind,
        status: "running",
        sent: 0,
        size: 0,
      });
    }
    try {
      if (op.kind === "mkdir") await runMkdir(op);
      else if (op.kind === "delete") await runDelete(op);
      else if (op.kind === "rename") await runRename(op);
      else await runUpload(op);
      if (op.kind !== "upload") finishJob(id, "done");
    } catch (error) {
      const key = op.path || op.from;
      const code = opError(error, op.kind === "upload" ? "upload" : "sync");
      markCooling(key);
      holdFailure(key, code);
      if (op.kind !== "upload") finishJob(id, "error", { error: code });
      else finishJob(`upload:${op.path}`, "error", { error: code });
      throw error;
    }
  }

  function kick() {
    if (stopped || pumping) return;
    pumping = true;
    void pump();
  }

  function kickUploads() {
    uploadReadyAt = Date.now() + 400;
    if (uploadTimer) clearTimeout(uploadTimer);
    uploadTimer = setTimeout(() => {
      uploadTimer = null;
      kick();
    }, 420);
    kick();
  }

  async function pump() {
    try {
      while (!stopped) {
        const started = [];
        while (busy.size < QUEUE_LIMIT) {
          const op = nextOp();
          if (!op) break;
          const key = op.path || op.from;
          busy.add(key);
          if (op.to) busy.add(op.to);
          started.push(
            runOp(op)
              .catch(() => {
                if (heldNow(key) || retryTimer) return;
                retryTimer = setTimeout(() => {
                  retryTimer = null;
                  kick();
                }, RETRY_MS);
              })
              .finally(() => {
                busy.delete(key);
                if (op.to) busy.delete(op.to);
              }),
          );
        }
        if (!started.length) {
          if (journalCount(journal) > 0 && Date.now() < uploadReadyAt) {
            if (uploadTimer) clearTimeout(uploadTimer);
            uploadTimer = setTimeout(() => {
              uploadTimer = null;
              kick();
            }, Math.max(20, uploadReadyAt - Date.now()));
          }
          break;
        }
        await Promise.race(started);
      }
    } finally {
      pumping = false;
      if (!stopped && nextOp() && busy.size < QUEUE_LIMIT) kick();
    }
  }

  async function restore() {
    journal = await loadJournal(account.id);
    for (const folder of journal.folders) {
      await mkdir(cachePath(folder), { recursive: true, mode: 0o700 });
    }
    for (const [rel, meta] of Object.entries(journal.uploads)) {
      try {
        const info = await stat(cachePath(rel));
        state.dirty.set(rel, { size: info.size });
        rememberNode(rel, state.nodes.get(rel), info.size, Number(meta.mtime) || info.mtimeMs);
      } catch (error) {
        if (!error || error.code !== "ENOENT") throw error;
        delete journal.uploads[rel];
      }
    }
    await persistJournal();
    await refresh();
    kick();
  }

  async function drain(timeoutMs = 4000) {
    const start = Date.now();
    kick();
    while (journalCount(journal) > 0 && Date.now() - start < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  async function closeQueue() {
    if (retryTimer) clearTimeout(retryTimer);
    if (uploadTimer) clearTimeout(uploadTimer);
    uploadReadyAt = 0;
    await drain(4000);
    stopped = true;
  }

  function statNode(rel) {
    if (!rel) return { kind: "folder", size: 0, mtime: Date.now() };
    if (hidden(rel)) return null;
    const node = state.nodes.get(rel);
    if (!node) return null;
    const cached = state.cache.get(rel)?.buf;
    const size = node.kind === "file"
      ? (state.dirty.has(rel) ? dirtySize(rel) : (cached ? cached.length : node.size))
      : 0;
    return {
      kind: node.kind,
      size,
      mtime: nodeMtime(node),
    };
  }

  function list(rel) {
    if (rel && hidden(rel)) return null;
    const names = new Set();
    const prefix = rel ? `${rel}/` : "";
    for (const nodePath of state.nodes.keys()) {
      if (hidden(nodePath) || nodePath.endsWith("/.pending.json") || nodePath === ".pending.json") continue;
      if (rel) {
        if (!nodePath.startsWith(prefix)) continue;
        const rest = nodePath.slice(prefix.length);
        if (rest) names.add(rest.split("/")[0]);
      } else if (nodePath) {
        names.add(nodePath.split("/")[0]);
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b, "pt"));
  }

  async function dropLocal(rel) {
    markGone(rel);
    await closeTree(rel);
    for (const key of [...state.nodes.keys()]) {
      if (!under(key, rel)) continue;
      state.nodes.delete(key);
      state.cache.delete(key);
      state.dirty.delete(key);
      delete journal.uploads[key];
    }
    journal.folders = journal.folders.filter((item) => !under(item, rel));
    journal.moves = journal.moves.filter((item) => !under(item.from, rel) && !under(item.to, rel));
    await rm(cachePath(rel), { force: true, recursive: true });
  }

  async function handle(request) {
    const rel = normalizeRel(request.path);
    if (request.op !== "refresh" && hidden(rel)) return { ok: false, error: "ENOENT" };
    if (request.op === "refresh") {
      await refresh();
      return { ok: true };
    }
    if (request.op === "stat") {
      const info = statNode(rel);
      return info ? { ok: true, ...info } : { ok: false, error: "ENOENT" };
    }
    if (request.op === "list") {
      const info = statNode(rel);
      if (!info || info.kind !== "folder") return { ok: false, error: "ENOENT" };
      return { ok: true, entries: list(rel) };
    }
    if (request.op === "read") {
      const offset = Number(request.offset) || 0;
      const size = Number(request.size) || 0;
      const data = await readSlice(rel, offset, size, !browseRead(request.pid));
      return { ok: true, data, size: data.length };
    }
    if (request.op === "write") {
      const node = state.nodes.get(rel);
      if (node && node.kind !== "file") return { ok: false, error: "EISDIR" };
      if (!node) {
        rememberNode(rel, null, 0, Date.now());
        await writeCache(rel, Buffer.alloc(0));
        state.dirty.set(rel, { size: 0 });
        await fileHandle(rel);
      } else {
        await ensureDirty(rel);
      }
      const chunk = Buffer.isBuffer(request.data) ? request.data : Buffer.from(request.data || "");
      const offset = Number(request.offset) || 0;
      const size = Math.max(dirtySize(rel), offset + chunk.length);
      await persistChunk(rel, chunk, offset, size);
      state.dirty.set(rel, { size });
      rememberNode(rel, state.nodes.get(rel), size, nodeMtime(state.nodes.get(rel)));
      return { ok: true, size: chunk.length };
    }
    if (request.op === "truncate") {
      const node = state.nodes.get(rel);
      if (node && node.kind !== "file") return { ok: false, error: "EISDIR" };
      if (!node) rememberNode(rel, null, 0, Date.now());
      const size = Math.max(0, Number(request.size) || 0);
      if (size === 0) {
        await writeCache(rel, Buffer.alloc(0));
        state.dirty.set(rel, { size: 0 });
        rememberNode(rel, state.nodes.get(rel), 0, nodeMtime(state.nodes.get(rel)));
        await fileHandle(rel);
        return { ok: true };
      }
      await ensureDirty(rel);
      const handle = handles.get(rel);
      if (handle) await handle.truncate(size);
      else await truncate(cachePath(rel), size);
      state.dirty.set(rel, { size });
      rememberNode(rel, state.nodes.get(rel), size, nodeMtime(state.nodes.get(rel)));
      return { ok: true };
    }
    if (request.op === "create") {
      if (state.nodes.has(rel)) return { ok: false, error: "EEXIST" };
      await writeCache(rel, Buffer.alloc(0));
      state.dirty.set(rel, { size: 0 });
      rememberNode(rel, null, 0, Date.now());
      await fileHandle(rel);
      return { ok: true };
    }
    if (request.op === "flush") {
      await localFlush(rel);
      return { ok: true };
    }
    if (request.op === "utimens") {
      const node = state.nodes.get(rel);
      if (!node) return { ok: false, error: "ENOENT" };
      const mtime = Number(request.mtime) || Date.now();
      rememberNode(rel, node, node.size, mtime);
      await stampCache(rel, mtime);
      if (node.kind === "file") {
        journal.uploads[rel] = {
          size: state.dirty.get(rel)?.size ?? node.size ?? 0,
          baseVersion: node.id ? node.version ?? 0 : journal.uploads[rel]?.baseVersion ?? 0,
          mtime,
        };
        await persistJournal();
        kickUploads();
      }
      return { ok: true };
    }
    if (request.op === "mkdir") {
      if (!rel || state.nodes.has(rel)) return { ok: false, error: "EEXIST" };
      const parent = parentOf(rel);
      if (parent && state.nodes.get(parent)?.kind !== "folder") {
        await refresh();
        if (state.nodes.get(parent)?.kind !== "folder") return { ok: false, error: "ENOENT" };
      }
      await mkdir(cachePath(rel), { recursive: true, mode: 0o700 });
      if (parent && state.nodes.get(parent)?.kind !== "folder") {
        await refresh();
        if (state.nodes.get(parent)?.kind !== "folder") return { ok: false, error: "ENOENT" };
      }
      rememberNode(rel, { kind: "folder" }, 0, Date.now());
      if (!journal.folders.includes(rel)) journal.folders.push(rel);
      await persistJournal();
      kick();
      return { ok: true };
    }
    if (request.op === "unlink" || request.op === "rmdir") {
      const node = state.nodes.get(rel);
      if (!node) return { ok: false, error: "ENOENT" };
      if (request.op === "rmdir") {
        if (node.kind !== "folder") return { ok: false, error: "ENOENT" };
        const kids = list(rel);
        if (kids && kids.length) return { ok: false, error: "ENOTEMPTY" };
      } else if (node.kind !== "file") {
        return { ok: false, error: "EISDIR" };
      }
      const remoteId = node.id;
      await dropLocal(rel);
      if (remoteId) journal.deletes.push({ path: rel, id: remoteId });
      await persistJournal();
      kick();
      return { ok: true };
    }
    if (request.op === "rename") {
      const from = normalizeRel(request.path);
      const to = normalizeRel(request.to);
      if (!from || !to || hidden(from) || hidden(to)) return { ok: false, error: "ENOENT" };
      const node = state.nodes.get(from);
      if (!node) return { ok: false, error: "ENOENT" };
      if (from === to) return { ok: true };
      const dest = state.nodes.get(to);
      if (dest) {
        if (dest.kind === "folder" && node.kind !== "folder") return { ok: false, error: "EISDIR" };
        if (dest.kind === "folder") {
          const kids = list(to);
          if (kids && kids.length) return { ok: false, error: "ENOTEMPTY" };
        }
        const destId = dest.id;
        await dropLocal(to);
        if (destId) journal.deletes.push({ path: to, id: destId });
      }
      const destParent = parentOf(to);
      if (destParent && state.nodes.get(destParent)?.kind !== "folder") return { ok: false, error: "ENOENT" };
      await closeTree(from);
      await ensureParent(cachePath(to));
      try {
        await rename(cachePath(from), cachePath(to));
      } catch (error) {
        if (!error || error.code !== "ENOENT") throw error;
      }
      const moved = [...state.nodes.entries()].filter(([key]) => under(key, from));
      markGone(from);
      markPresent(to);
      for (const [key] of moved) state.nodes.delete(key);
      for (const [key, value] of moved) {
        const next = rewrite(key, from, to);
        state.nodes.set(next, { ...value, path: next });
        if (state.cache.has(key)) {
          state.cache.set(next, state.cache.get(key));
          state.cache.delete(key);
        }
        if (state.dirty.has(key)) {
          state.dirty.set(next, state.dirty.get(key));
          state.dirty.delete(key);
        }
      }
      journal = remapJournal(journal, from, to);
      if (node.id) journal.moves.push({ from, to, id: node.id });
      await persistJournal();
      kick();
      return { ok: true };
    }
    return { ok: false, error: "EINVAL" };
  }

  return { refresh, restore, handle, drain, closeQueue, syncStatus, sha };
}

export async function startDriveServer(account, onSync = () => {}, onStatus = () => {}) {
  const drive = createDrive(account, onSync, onStatus);
  await drive.restore();
  const token = randomBytes(16).toString("hex");
  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let authed = false;
    let pumping = false;
    let pending = false;
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      pending = true;
      void drain();
    });
    async function drain() {
      if (pumping) return;
      pumping = true;
      pending = false;
      try {
        while (true) {
          if (!authed) {
            const index = buffer.indexOf(0x0a);
            if (index === -1) return;
            const line = buffer.subarray(0, index).toString("utf8");
            buffer = buffer.subarray(index + 1);
            let request;
            try {
              request = JSON.parse(line);
            } catch {
              socket.write(`${JSON.stringify({ ok: false })}\n`);
              socket.end();
              return;
            }
            authed = tokenMatches(request.token, token);
            socket.write(`${JSON.stringify({ ok: authed })}\n`);
            if (!authed) {
              socket.end();
              return;
            }
            continue;
          }
          const next = takeFrame(buffer);
          if (!next) return;
          if (next.error) {
            socket.write(encodeResponse(statusFromError("EINVAL")));
            socket.end();
            return;
          }
          buffer = next.rest;
          const request = decodeRequest(next.frame);
          if (!request) {
            socket.write(encodeResponse(statusFromError("EINVAL")));
            continue;
          }
          try {
            const response = await drive.handle(request);
            if (!response.ok) socket.write(encodeResponse(statusFromError(response.error)));
            else socket.write(encodeOk(request, response));
          } catch (error) {
            const code = error && error.code === "ENOENT" ? "ENOENT" : error?.code === "EISDIR" ? "EISDIR" : error?.message === "locked" ? "EACCES" : "EIO";
            socket.write(encodeResponse(statusFromError(code)));
          }
        }
      } finally {
        pumping = false;
        if (pending && !socket.destroyed) void drain();
      }
    }
  });
  await new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", resolve);
    server.on("error", reject);
  });
  const address = server.address();
  const timer = setInterval(() => {
    drive.refresh().catch(() => undefined);
  }, 8000);
  return {
    port: address.port,
    token,
    status: () => drive.syncStatus(),
    drain: () => drive.drain(4000),
    close: async () => {
      clearInterval(timer);
      await drive.closeQueue();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
