#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const rl = readline.createInterface({ input, output });

async function ask(label, fallback = "") {
  const value = (await rl.question(fallback ? `${label} [${fallback}]: ` : `${label}: `)).trim();
  return value || fallback;
}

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

async function api(server, token, pathname, init = {}) {
  const res = await fetch(`${server}${pathname}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  return res;
}

async function syncOnce(server, token, folder, state) {
  const snapRes = await api(server, token, `/api/sync?since=${state.cursor || 0}`);
  if (!snapRes.ok) throw new Error("sync failed");
  const snap = await snapRes.json();
  const lockedPaths = snap.nodes.filter((n) => n.kind === "folder" && n.locked).map((n) => n.path);
  const underLocked = (rel) => lockedPaths.some((folder) => rel === folder || rel.startsWith(`${folder}/`));
  const remote = new Map(snap.nodes.filter((n) => n.kind === "file").map((n) => [n.path, n]));

  for (const node of remote.values()) {
    const localPath = path.join(folder, node.path);
    let localSha = null;
    try {
      localSha = sha(await readFile(localPath));
    } catch {
      localSha = null;
    }
    const known = state.files[node.path];
    if (localSha && known && localSha !== known.sha && node.version !== known.version) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const conflict = localPath.replace(/(\.[^./]+)?$/, ` (conflito ${stamp})$1`);
      await writeFile(conflict, await readFile(localPath));
    }
    if (!localSha || (node.sha && localSha !== node.sha && (!known || localSha === known.sha))) {
      const fileRes = await api(server, token, `/api/files/${node.id}?download=1`);
      if (fileRes.status === 423) {
        console.log(`Pasta protegida: ${node.path}`);
        continue;
      }
      if (!fileRes.ok) continue;
      await mkdir(path.dirname(localPath), { recursive: true });
      const buf = Buffer.from(await fileRes.arrayBuffer());
      await writeFile(localPath, buf);
      state.files[node.path] = { sha: sha(buf), version: node.version, id: node.id };
    } else if (localSha) {
      state.files[node.path] = { sha: localSha, version: node.version, id: node.id };
    }
  }

  const localFiles = await walk(folder);
  for (const rel of localFiles) {
    if (underLocked(rel)) continue;
    const full = path.join(folder, rel);
    const buf = await readFile(full);
    const localSha = sha(buf);
    const known = state.files[rel];
    const remoteNode = remote.get(rel);
    if (!remoteNode || !known || known.sha !== localSha) {
      const baseVersion = remoteNode?.version ?? 0;
      const up = await api(
        server,
        token,
        `/api/sync/upload?path=${encodeURIComponent(rel)}&baseVersion=${baseVersion}`,
        { method: "POST", body: buf },
      );
      const data = await up.json();
      if (data.conflict) console.log(`Conflito guardado: ${data.node.name}`);
      if (data.node) state.files[rel] = { sha: localSha, version: data.node.version, id: data.node.id };
    }
  }

  for (const rel of Object.keys(state.files)) {
    if (!localFiles.includes(rel) && remote.has(rel)) {
      await api(server, token, `/api/nodes/${remote.get(rel).id}`, { method: "DELETE" });
      delete state.files[rel];
    }
    if (!remote.has(rel) && !localFiles.includes(rel)) delete state.files[rel];
    if (!remote.has(rel) && localFiles.includes(rel) && state.files[rel] && !underLocked(rel)) {
      if (state.cursor > 0) {
        await unlink(path.join(folder, rel)).catch(() => undefined);
        delete state.files[rel];
      }
    }
  }

  state.cursor = snap.cursor;
  await writeFile(path.join(folder, ".tscloud-state.json"), JSON.stringify(state, null, 2));
}

async function main() {
  const server = (await ask("Servidor", "http://127.0.0.1:43127")).replace(/\/$/, "");
  const username = await ask("Utilizador ou email");
  const password = await ask("Palavra-passe");
  const folder = path.resolve(await ask("Pasta local", path.join(process.cwd(), "TSCloud")));
  await mkdir(folder, { recursive: true });
  const login = await fetch(`${server}/api/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password, name: path.basename(folder) }),
  });
  if (!login.ok) {
    console.error("Não foi possível iniciar sessão.");
    process.exit(1);
  }
  const { token } = await login.json();
  let state = { cursor: 0, files: {} };
  try {
    state = JSON.parse(await readFile(path.join(folder, ".tscloud-state.json"), "utf8"));
  } catch {
    /* first run */
  }
  console.log(`A sincronizar ${folder}`);
  const tick = async () => {
    try {
      await syncOnce(server, token, folder, state);
      console.log(`Sincronizado ${new Date().toLocaleTimeString()}`);
    } catch (error) {
      console.error(error.message || error);
    }
  };
  await tick();
  setInterval(tick, 8000);
}

main();
