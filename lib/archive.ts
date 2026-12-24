import { blobPath, decryptFile } from "@/lib/crypto";
import { ancestorLocked, fileKeyOf, isDriveRoot, listChildren, type NodeRow } from "@/lib/nodes";
import { requireAccessibleNode } from "@/lib/guard";
import { json } from "@/lib/http";
import type { AuthUser } from "@/lib/session";
import type { ZipSource } from "@/lib/zip";

const MAX_IDS = 100;
const MAX_FILES = 2000;
const MAX_BYTES = 2 * 1024 * 1024 * 1024;
const NODE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ArchivePlan = {
  filename: string;
  entries: { path: string; mtime: string; dir: boolean; node?: NodeRow }[];
};

function safePart(name: string) {
  const trimmed = name.replace(/[\\/]/g, "_").trim();
  if (!trimmed || trimmed === "." || trimmed === "..") return "item";
  return trimmed;
}

function uniquePath(path: string, used: Set<string>) {
  if (!used.has(path)) {
    used.add(path);
    return path;
  }
  const dir = path.endsWith("/");
  const base = dir ? path.slice(0, -1) : path;
  const dot = dir ? -1 : base.lastIndexOf(".");
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : "";
  let index = 2;
  let next = `${stem} (${index})${ext}${dir ? "/" : ""}`;
  while (used.has(next)) {
    index += 1;
    next = `${stem} (${index})${ext}${dir ? "/" : ""}`;
  }
  used.add(next);
  return next;
}

async function readNodeBytes(node: NodeRow) {
  const key = await fileKeyOf(node);
  const parts: Buffer[] = [];
  for await (const chunk of decryptFile(blobPath(node.id), key)) parts.push(Buffer.from(chunk));
  return Buffer.concat(parts);
}

async function walk(
  user: AuthUser,
  node: NodeRow,
  prefix: string,
  plan: ArchivePlan,
  seen: Set<string>,
  used: Set<string>,
  totals: { files: number; bytes: number },
) {
  if (seen.has(node.id)) return;
  seen.add(node.id);
  if (node.kind === "file") {
    if (node.contentSealed) throw new Error("vault_required");
    totals.files += 1;
    totals.bytes += node.size;
    if (totals.files > MAX_FILES || totals.bytes > MAX_BYTES) throw new Error("too_large");
    plan.entries.push({
      path: uniquePath(`${prefix}${safePart(node.name)}`, used),
      mtime: node.updatedAt,
      dir: false,
      node,
    });
    return;
  }
  const folderName = isDriveRoot(node) ? "My files" : safePart(node.name);
  const folderPath = uniquePath(`${prefix}${folderName}/`, used);
  plan.entries.push({ path: folderPath, mtime: node.updatedAt, dir: true });
  const children = await listChildren(node.ownerId, node.id);
  for (const child of children) {
    if (child.kind === "folder" && (await ancestorLocked(user.sessionId, child))) continue;
    const access = await requireAccessibleNode(user, child.id);
    if ("error" in access || access.locked) continue;
    await walk(user, access.node, folderPath, plan, seen, used, totals);
  }
}

export function readArchiveIds(value: unknown) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_IDS) return null;
  const ids = value.filter((item): item is string => typeof item === "string" && NODE_ID.test(item));
  return ids.length === value.length ? ids : null;
}

export async function planArchive(user: AuthUser, ids: string[]) {
  const plan: ArchivePlan = { filename: "download.zip", entries: [] };
  const seen = new Set<string>();
  const used = new Set<string>();
  const totals = { files: 0, bytes: 0 };
  const roots: NodeRow[] = [];
  for (const id of ids) {
    const access = await requireAccessibleNode(user, id);
    if ("error" in access) return { error: access.error };
    if (access.locked) return { error: json({ error: "locked" }, 423) };
    if (access.node.contentSealed) return { error: json({ error: "vault_required" }, 400) };
    roots.push(access.node);
  }
  if (roots.length === 1 && roots[0].kind === "folder") {
    const label = isDriveRoot(roots[0]) ? "My files" : safePart(roots[0].name);
    plan.filename = `${label}.zip`;
  }
  try {
    for (const node of roots) await walk(user, node, "", plan, seen, used, totals);
  } catch (error) {
    if (error instanceof Error && error.message === "too_large") {
      return { error: json({ error: "too_large" }, 413) };
    }
    if (error instanceof Error && error.message === "vault_required") {
      return { error: json({ error: "vault_required" }, 400) };
    }
    throw error;
  }
  return { plan };
}

export async function* archiveEntries(plan: ArchivePlan): AsyncGenerator<ZipSource> {
  for (const entry of plan.entries) {
    if (entry.dir || !entry.node) {
      yield { path: entry.path, mtime: entry.mtime, dir: true };
      continue;
    }
    yield {
      path: entry.path,
      mtime: entry.mtime,
      data: await readNodeBytes(entry.node),
    };
  }
}
