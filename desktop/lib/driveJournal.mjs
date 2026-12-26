import { chmod, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cacheRoot } from "./paths.mjs";

export function journalPath(accountId) {
  return path.join(cacheRoot(), accountId, ".pending.json");
}

export function emptyJournal() {
  return { uploads: {}, folders: [], deletes: [], moves: [] };
}

export async function loadJournal(accountId) {
  try {
    const raw = JSON.parse(await readFile(journalPath(accountId), "utf8"));
    return {
      uploads: raw.uploads && typeof raw.uploads === "object" ? raw.uploads : {},
      folders: Array.isArray(raw.folders) ? raw.folders.filter((item) => typeof item === "string") : [],
      deletes: Array.isArray(raw.deletes) ? raw.deletes.filter((item) => item && typeof item.path === "string") : [],
      moves: Array.isArray(raw.moves) ? raw.moves.filter((item) => item && typeof item.from === "string" && typeof item.to === "string") : [],
    };
  } catch (error) {
    if (error && error.code === "ENOENT") return emptyJournal();
    throw error;
  }
}

export async function saveJournal(accountId, journal) {
  const file = journalPath(accountId);
  await writeFile(file, JSON.stringify(journal, null, 2), { mode: 0o600 });
  await chmod(file, 0o600);
}

export function journalCount(journal) {
  return Object.keys(journal.uploads).length + journal.folders.length + journal.deletes.length + journal.moves.length;
}

function under(rel, root) {
  return rel === root || rel.startsWith(`${root}/`);
}

function rewrite(rel, from, to) {
  if (rel === from) return to;
  if (rel.startsWith(`${from}/`)) return `${to}${rel.slice(from.length)}`;
  return rel;
}

function journalDeleted(rel, journal) {
  return journal.deletes.some((item) => under(rel, item.path));
}

export function applyJournal(nodes, journal, localNodes) {
  const next = new Map(nodes);
  for (const item of journal.deletes) {
    for (const key of [...next.keys()]) {
      if (under(key, item.path)) next.delete(key);
    }
  }
  for (const move of journal.moves) {
    const entries = [...next.entries()].filter(([key]) => under(key, move.from));
    for (const [key] of entries) next.delete(key);
    for (const [key, node] of entries) {
      const pathName = rewrite(key, move.from, move.to);
      next.set(pathName, { ...node, path: pathName });
    }
  }
  for (const folder of journal.folders) {
    if (!next.has(folder)) {
      next.set(folder, localNodes.get(folder) || {
        id: "",
        path: folder,
        kind: "folder",
        size: 0,
        version: 0,
        updatedAt: new Date().toISOString(),
      });
    }
  }
  for (const [rel, meta] of Object.entries(journal.uploads)) {
    const current = next.get(rel) || localNodes.get(rel) || {};
    const mtime = Number(meta.mtime) || Date.now();
    next.set(rel, {
      ...current,
      id: current.id || "",
      path: rel,
      kind: "file",
      size: Number(meta.size) || 0,
      version: current.version ?? meta.baseVersion ?? 0,
      updatedAt: new Date(mtime).toISOString(),
      mtime,
    });
  }
  return next;
}

export function retainLocalNodes(next, previous, journal, stale = false) {
  for (const [rel, node] of previous) {
    if (journalDeleted(rel, journal)) continue;
    const current = next.get(rel);
    if (current) {
      if (stale && (node.version || 0) > (current.version || 0)) next.set(rel, node);
      continue;
    }
    if (stale || !node.id || journal.uploads[rel] || journal.folders.includes(rel)) {
      next.set(rel, node);
    }
  }
  return next;
}

export function dropGoneNodes(next, gone) {
  if (!gone.size) return next;
  for (const key of [...next.keys()]) {
    for (const rel of gone) {
      if (under(key, rel)) {
        next.delete(key);
        break;
      }
    }
  }
  return next;
}

export function remapJournal(journal, from, to) {
  const next = {
    uploads: {},
    folders: journal.folders.map((folder) => rewrite(folder, from, to)),
    deletes: journal.deletes.map((item) => ({ ...item, path: rewrite(item.path, from, to) })),
    moves: journal.moves.map((item) => ({
      ...item,
      from: rewrite(item.from, from, to),
      to: rewrite(item.to, from, to),
    })),
  };
  for (const [rel, meta] of Object.entries(journal.uploads)) {
    next.uploads[rewrite(rel, from, to)] = meta;
  }
  return next;
}
