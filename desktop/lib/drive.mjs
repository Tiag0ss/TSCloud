import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { chmod, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { deleteNode, downloadFile, makeFolder, renameNode, snapshot, uploadFile } from "./api.mjs";
import { cacheRoot, normalizeRel, underSkipped } from "./paths.mjs";
import { openRemoteFile, sealLocalFile, sealLocalName } from "./vaultSession.mjs";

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

export function createDrive(account, onSync = () => {}) {
  const state = {
    nodes: new Map(),
    skipped: [],
    protected: [],
    rootId: null,
    cache: new Map(),
    dirty: new Set(),
  };

  async function refresh() {
    const snap = await snapshot(account, 0);
    const nodes = new Map();
    for (const node of snap.nodes || []) nodes.set(node.path, node);
    state.nodes = nodes;
    state.skipped = (snap.skipped || []).map((item) => item.path).filter(Boolean);
    state.protected = Array.isArray(snap.protected) ? snap.protected : [];
    state.rootId = snap.rootId;
  }

  function hidden(rel) {
    return underSkipped(rel, state.skipped);
  }

  function cachePath(rel) {
    return path.join(cacheRoot(), account.id, rel);
  }

  async function writeCache(rel, buf) {
    const file = cachePath(rel);
    await mkdir(cacheRoot(), { recursive: true, mode: 0o700 });
    await chmod(cacheRoot(), 0o700);
    await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
    await writeFile(file, buf, { mode: 0o600 });
    await chmod(file, 0o600);
  }

  async function fileBytes(rel, announce = true) {
    const node = state.nodes.get(rel);
    if (!node || node.kind !== "file") throw Object.assign(new Error("missing"), { code: "ENOENT" });
    const cached = state.cache.get(rel);
    if (cached && cached.version === node.version && !state.dirty.has(rel)) return cached.buf;
    if (state.dirty.has(rel)) {
      const buf = await readFile(cachePath(rel));
      state.cache.set(rel, { version: node.version, buf });
      return buf;
    }
    const downloaded = await downloadFile(account, node.id);
    const buf = openRemoteFile(account.id, state.protected, rel, downloaded);
    await writeCache(rel, buf);
    state.cache.set(rel, { version: node.version, buf });
    if (announce) onSync({ action: "download", path: rel });
    return buf;
  }

  async function flush(rel) {
    if (!state.dirty.has(rel)) return;
    const buf = await readFile(cachePath(rel));
    const node = state.nodes.get(rel);
    const sealed = sealLocalFile(account.id, state.protected, rel, buf);
    const parent = parentOf(rel);
    const parentId = parent ? state.nodes.get(parent)?.id : state.rootId;
    const nameExtra = sealLocalName(account.id, state.protected, rel, parentId, baseOf(rel));
    const data = await uploadFile(account, rel, sealed.buf, node?.version ?? 0, { ...sealed.extra, ...nameExtra });
    state.dirty.delete(rel);
    onSync({ action: "upload", path: rel });
    await refresh();
    const fresh = state.nodes.get(rel) || data.node;
    if (fresh) state.cache.set(rel, { version: fresh.version, buf });
  }

  function stat(rel) {
    if (!rel) return { kind: "folder", size: 0, mtime: Date.now() };
    if (hidden(rel)) return null;
    const node = state.nodes.get(rel);
    if (!node) return null;
    return {
      kind: node.kind,
      size: node.kind === "file" ? (state.cache.get(rel)?.buf.length ?? node.size) : 0,
      mtime: Date.parse(node.updatedAt) || Date.now(),
    };
  }

  function list(rel) {
    if (rel && hidden(rel)) return null;
    const names = new Set();
    const prefix = rel ? `${rel}/` : "";
    for (const nodePath of state.nodes.keys()) {
      if (hidden(nodePath)) continue;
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

  async function handle(request) {
    const rel = normalizeRel(request.path);
    if (request.op !== "refresh" && hidden(rel)) return { ok: false, error: "ENOENT" };
    if (request.op === "refresh") {
      await refresh();
      return { ok: true };
    }
    if (request.op === "stat") {
      const info = stat(rel);
      return info ? { ok: true, ...info } : { ok: false, error: "ENOENT" };
    }
    if (request.op === "list") {
      const info = stat(rel);
      if (!info || info.kind !== "folder") return { ok: false, error: "ENOENT" };
      return { ok: true, entries: list(rel) };
    }
    if (request.op === "read") {
      const buf = await fileBytes(rel, !browseRead(request.pid));
      const offset = Number(request.offset) || 0;
      const size = Number(request.size) || 0;
      const slice = buf.subarray(offset, offset + size);
      return { ok: true, data: slice.toString("base64"), size: slice.length };
    }
    if (request.op === "write") {
      const node = state.nodes.get(rel);
      let buf = Buffer.alloc(0);
      if (node?.kind === "file") buf = Buffer.from(await fileBytes(rel));
      else if (node) return { ok: false, error: "EISDIR" };
      const chunk = Buffer.from(request.data || "", "base64");
      const offset = Number(request.offset) || 0;
      const next = Buffer.alloc(Math.max(buf.length, offset + chunk.length));
      buf.copy(next);
      chunk.copy(next, offset);
      await writeCache(rel, next);
      state.cache.set(rel, { version: node?.version ?? 0, buf: next });
      state.dirty.add(rel);
      if (!node) {
        state.nodes.set(rel, {
          id: "",
          path: rel,
          kind: "file",
          size: next.length,
          version: 0,
          updatedAt: new Date().toISOString(),
        });
      }
      return { ok: true, size: chunk.length };
    }
    if (request.op === "truncate") {
      const node = state.nodes.get(rel);
      let buf = node?.kind === "file" ? Buffer.from(await fileBytes(rel)) : Buffer.alloc(0);
      const size = Math.max(0, Number(request.size) || 0);
      const next = Buffer.alloc(size);
      buf.copy(next, 0, 0, Math.min(buf.length, size));
      await writeCache(rel, next);
      state.cache.set(rel, { version: node?.version ?? 0, buf: next });
      state.dirty.add(rel);
      return { ok: true };
    }
    if (request.op === "create") {
      if (state.nodes.has(rel)) return { ok: false, error: "EEXIST" };
      await writeCache(rel, Buffer.alloc(0));
      state.cache.set(rel, { version: 0, buf: Buffer.alloc(0) });
      state.dirty.add(rel);
      state.nodes.set(rel, {
        id: "",
        path: rel,
        kind: "file",
        size: 0,
        version: 0,
        updatedAt: new Date().toISOString(),
      });
      return { ok: true };
    }
    if (request.op === "flush") {
      await flush(rel);
      return { ok: true };
    }
    if (request.op === "mkdir") {
      if (!rel || state.nodes.has(rel)) return { ok: false, error: "EEXIST" };
      const parent = parentOf(rel);
      const parentId = parent ? state.nodes.get(parent)?.id : state.rootId;
      await makeFolder(account, rel, sealLocalName(account.id, state.protected, rel, parentId, baseOf(rel)));
      await refresh();
      return { ok: true };
    }
    if (request.op === "unlink" || request.op === "rmdir") {
      const node = state.nodes.get(rel);
      if (!node) return { ok: false, error: "ENOENT" };
      if (request.op === "rmdir") {
        const kids = list(rel);
        if (kids && kids.length) return { ok: false, error: "ENOTEMPTY" };
      }
      if (node.id) await deleteNode(account, node.id);
      if (node.kind === "file") onSync({ action: "delete", path: rel });
      state.nodes.delete(rel);
      state.cache.delete(rel);
      state.dirty.delete(rel);
      await rm(cachePath(rel), { force: true, recursive: true });
      await refresh();
      return { ok: true };
    }
    if (request.op === "rename") {
      const from = normalizeRel(request.path);
      const to = normalizeRel(request.to);
      if (hidden(from) || hidden(to)) return { ok: false, error: "ENOENT" };
      await flush(from);
      const node = state.nodes.get(from);
      if (!node?.id) return { ok: false, error: "ENOENT" };
      const destParent = parentOf(to);
      const destName = baseOf(to);
      const parentId = destParent ? state.nodes.get(destParent)?.id : state.rootId;
      if (destParent && !parentId) return { ok: false, error: "ENOENT" };
      const sameParent = parentOf(from) === destParent;
      const extra = node.nameSealed
        ? sealLocalName(account.id, state.protected, to, parentId, destName)
        : {};
      await renameNode(
        account,
        node.id,
        node.nameSealed ? "" : destName,
        sameParent ? undefined : parentId,
        node.nameSealed ? { sealedName: extra.sealedName, nameHash: extra.nameHash } : {},
      );
      if (!sameParent && baseOf(from) !== destName) {
        await renameNode(account, node.id, node.nameSealed ? "" : destName, undefined, node.nameSealed ? { sealedName: extra.sealedName, nameHash: extra.nameHash } : {});
      }
      await refresh();
      return { ok: true };
    }
    return { ok: false, error: "EINVAL" };
  }

  return { refresh, handle, sha };
}

export async function startDriveServer(account, onSync = () => {}) {
  const drive = createDrive(account, onSync);
  await drive.refresh();
  const token = randomBytes(16).toString("hex");
  const server = net.createServer((socket) => {
    let buffer = "";
    let authed = false;
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      void drain();
    });
    async function drain() {
      while (buffer.includes("\n")) {
        const index = buffer.indexOf("\n");
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        let request;
        try {
          request = JSON.parse(line);
        } catch {
          socket.write(`${JSON.stringify({ ok: false, error: "EINVAL" })}\n`);
          continue;
        }
        if (!authed) {
          authed = tokenMatches(request.token, token);
          socket.write(`${JSON.stringify({ ok: authed })}\n`);
          if (!authed) socket.end();
          continue;
        }
        try {
          const response = await drive.handle(request);
          socket.write(`${JSON.stringify(response)}\n`);
        } catch (error) {
          const code = error && error.code === "ENOENT" ? "ENOENT" : error?.message === "locked" ? "EACCES" : "EIO";
          socket.write(`${JSON.stringify({ ok: false, error: code })}\n`);
        }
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
    close: async () => {
      clearInterval(timer);
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
