import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, stat, unlink, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { deleteNode, downloadFile, snapshot, uploadFile } from "./api.mjs";
import { openRemoteFile, sealLocalFile, sealLocalName } from "./vaultSession.mjs";
import { underSkipped } from "./paths.mjs";

function sha(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

async function walk(dir, base = dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".tscloud-state.json") continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full).split(path.sep).join("/");
    if (entry.isDirectory()) await walk(full, base, out);
    else out.push(rel);
  }
  return out;
}

function skippedPaths(snap) {
  return (snap.skipped || []).map((item) => item.path).filter(Boolean);
}

async function localMeta(localPath, known) {
  const info = await stat(localPath);
  if (known?.sha && known.mtimeMs === info.mtimeMs && known.size === info.size) {
    return { sha: known.sha, mtimeMs: info.mtimeMs, size: info.size, unchanged: true };
  }
  const buf = await readFile(localPath);
  return { sha: sha(buf), buf, mtimeMs: info.mtimeMs, size: info.size, unchanged: false };
}

function rememberFile(state, rel, shaValue, version, id, meta) {
  state.files[rel] = {
    sha: shaValue,
    version,
    id,
    mtimeMs: meta.mtimeMs,
    size: meta.size,
  };
}

export async function loadState(folder) {
  try {
    return JSON.parse(await readFile(path.join(folder, ".tscloud-state.json"), "utf8"));
  } catch (error) {
    if (error && error.code === "ENOENT") return { cursor: 0, files: {} };
    throw error;
  }
}

export async function syncOnce(account, folder, state, onEvent = () => {}) {
  await mkdir(folder, { recursive: true });
  const snap = await snapshot(account, state.cursor || 0);
  const skipped = skippedPaths(snap);
  const remote = new Map(snap.nodes.filter((node) => node.kind === "file").map((node) => [node.path, node]));

  for (const node of remote.values()) {
    const localPath = path.join(folder, node.path);
    let local = null;
    try {
      local = await localMeta(localPath, state.files[node.path]);
    } catch (error) {
      if (!error || error.code !== "ENOENT") throw error;
    }
    const localSha = local?.sha ?? null;
    const known = state.files[node.path];
    if (localSha && known && localSha !== known.sha && node.version !== known.version) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const conflict = localPath.replace(/(\.[^./]+)?$/, ` (conflito ${stamp})$1`);
      await writeFile(conflict, local.buf ?? (await readFile(localPath)));
      onEvent({ action: "conflict", path: node.path });
    }
    if (!localSha || (node.sha && localSha !== node.sha && (!known || localSha === known.sha))) {
      const downloaded = await downloadFile(account, node.id);
      const buf = openRemoteFile(account.id, snap.protected, node.path, downloaded);
      await mkdir(path.dirname(localPath), { recursive: true });
      await writeFile(localPath, buf);
      const remoteTime = Date.parse(node.updatedAt);
      if (Number.isFinite(remoteTime)) {
        const when = new Date(remoteTime);
        await utimes(localPath, when, when);
      }
      const info = await stat(localPath);
      rememberFile(state, node.path, sha(buf), node.version, node.id, info);
      onEvent({ action: "download", path: node.path });
    } else if (localSha) {
      rememberFile(state, node.path, localSha, node.version, node.id, local);
    }
  }

  for (const node of snap.nodes.filter((item) => item.kind === "folder")) {
    await mkdir(path.join(folder, node.path), { recursive: true });
  }

  const localFiles = await walk(folder);
  for (const rel of localFiles) {
    if (underSkipped(rel, skipped)) continue;
    const full = path.join(folder, rel);
    const known = state.files[rel];
    const remoteNode = remote.get(rel);
    const local = await localMeta(full, known);
    if (local.unchanged && remoteNode && known && known.version === remoteNode.version) continue;
    const localSha = local.sha;
    if (!remoteNode || !known || known.sha !== localSha) {
      const buf = local.buf ?? (await readFile(full));
      const sealed = sealLocalFile(account.id, snap.protected, rel, buf);
      const parentRel = rel.includes("/") ? rel.slice(0, rel.lastIndexOf("/")) : "";
      const parentNode = parentRel
        ? snap.nodes.find((node) => node.kind === "folder" && node.path === parentRel)
        : snap.nodes.find((node) => node.parentId == null && !node.name);
      const nameExtra = sealLocalName(account.id, snap.protected, rel, parentNode?.id || snap.rootId, rel.split("/").pop());
      const body = sealed.extra.sealed ? sealed.buf : createReadStream(full);
      const extra = sealed.extra.sealed
        ? { ...sealed.extra, ...nameExtra, mtime: local.mtimeMs }
        : { ...nameExtra, size: local.size, mtime: local.mtimeMs };
      const data = await uploadFile(account, rel, body, remoteNode?.version ?? 0, extra);
      if (data.conflict) onEvent({ action: "conflict", path: data.node?.name || rel });
      if (data.node) {
        const info = await stat(full);
        rememberFile(state, rel, localSha, data.node.version, data.node.id, info);
        onEvent({ action: "upload", path: rel });
      }
    }
  }

  for (const rel of Object.keys(state.files)) {
    if (underSkipped(rel, skipped)) continue;
    if (!localFiles.includes(rel) && remote.has(rel)) {
      await deleteNode(account, remote.get(rel).id);
      delete state.files[rel];
      onEvent({ action: "delete", path: rel });
    }
    if (!remote.has(rel) && !localFiles.includes(rel)) delete state.files[rel];
    if (!remote.has(rel) && localFiles.includes(rel) && state.files[rel]) {
      if (state.cursor > 0) {
        await unlink(path.join(folder, rel)).catch((error) => {
          if (!error || error.code !== "ENOENT") throw error;
        });
        delete state.files[rel];
        onEvent({ action: "delete", path: rel });
      }
    }
  }

  state.cursor = snap.cursor;
  await writeFile(path.join(folder, ".tscloud-state.json"), JSON.stringify(state, null, 2));
  return state;
}
