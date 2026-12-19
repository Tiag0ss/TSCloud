import { badName, json, refuseCrossSite } from "@/lib/http";
import {
  conflictName,
  createFolder,
  ensureRoot,
  findChild,
  getNode,
  mimeFor,
  toPublic,
  writeFileNode,
} from "@/lib/nodes";
import { requireUser } from "@/lib/guard";
import { parentUnlocked } from "@/lib/sync";
import { contentLengthTooLarge, limitedBody, UploadTooLarge } from "@/lib/upload";

async function ensurePath(ownerId: string, sessionId: string, rootId: string, parts: string[]) {
  let parentId = rootId;
  for (const part of parts) {
    const parent = await getNode(parentId);
    if (!parent || !(await parentUnlocked(sessionId, parent))) {
      throw new Error("locked");
    }
    const existing = await findChild(ownerId, parentId, part);
    if (existing?.kind === "folder") {
      if (!(await parentUnlocked(sessionId, existing))) throw new Error("locked");
      parentId = existing.id;
      continue;
    }
    if (existing) throw new Error("not_folder");
    const folder = await createFolder(ownerId, parentId, part);
    parentId = folder.id;
  }
  return parentId;
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const rel = url.searchParams.get("path") ?? "";
  const baseVersion = Number(url.searchParams.get("baseVersion") || "0");
  const parts = rel.split("/").filter(Boolean);
  const name = parts.pop() ?? "";
  if (!name || badName(name) || parts.some((part) => badName(part))) return json({ error: "bad_name" }, 400);
  if (contentLengthTooLarge(request)) return json({ error: "too_large" }, 413);
  const root = await ensureRoot(auth.user.id);
  let parentId: string;
  try {
    parentId = await ensurePath(auth.user.id, auth.user.sessionId, root.id, parts);
  } catch (error) {
    if (error instanceof Error && error.message === "locked") return json({ error: "locked" }, 423);
    if (error instanceof Error && error.message === "not_folder") return json({ error: "not_folder" }, 400);
    throw error;
  }
  const parent = await getNode(parentId);
  if (!parent || !(await parentUnlocked(auth.user.sessionId, parent))) return json({ error: "locked" }, 423);
  const existing = await findChild(auth.user.id, parentId, name);
  if (existing && existing.kind !== "file") return json({ error: "exists" }, 409);
  try {
    if (existing && baseVersion > 0 && existing.version !== baseVersion) {
      const copy = conflictName(name);
      const node = await writeFileNode({
        ownerId: auth.user.id,
        parentId,
        name: copy,
        mime: mimeFor(copy),
        source: limitedBody(request),
      });
      return json({ conflict: true, node: toPublic(node, false), kept: toPublic(existing, false) });
    }
    const node = await writeFileNode({
      ownerId: auth.user.id,
      parentId,
      name,
      mime: mimeFor(name),
      source: limitedBody(request),
      existing,
    });
    const fresh = await getNode(node.id);
    return json({ conflict: false, node: fresh ? toPublic(fresh, false) : null });
  } catch (error) {
    if (error instanceof UploadTooLarge || (error instanceof Error && error.message === "too_large")) {
      return json({ error: "too_large" }, 413);
    }
    throw error;
  }
}
