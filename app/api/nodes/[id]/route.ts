import { badName, json, refuseCrossSite } from "@/lib/http";
import {
  deleteNode,
  findChild,
  getNode,
  moveNode,
  readFileBytes,
  renameNode,
  setFolderPassword,
  toPublic,
  unlockFolder,
} from "@/lib/nodes";
import { requireOwnedNode, requireUser } from "@/lib/guard";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireOwnedNode(auth.user, id);
  if ("error" in access) return access.error;
  return json({ node: toPublic(access.node, access.locked) });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const node = await getNode(id);
  if (!node || node.ownerId !== auth.user.id) return json({ error: "not_found" }, 404);
  const body = (await request.json()) as {
    name?: string;
    parentId?: string;
    password?: string | null;
    unlock?: string;
  };
  if (typeof body.unlock === "string") {
    if (node.kind !== "folder") return json({ error: "not_folder" }, 400);
    const attemptKey = `${clientAddress(request)}:folder:${node.id}`;
    if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    const ok = await unlockFolder(auth.user.sessionId, node, body.unlock);
    if (!ok) {
      noteFailure(attemptKey);
      return json({ error: "bad_password" }, 403);
    }
    clearFailures(attemptKey);
    return json({ ok: true });
  }
  const access = await requireOwnedNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked) return json({ error: "locked" }, 423);
  if (body.password !== undefined) {
    if (node.kind !== "folder" || !node.parentId) return json({ error: "not_folder" }, 400);
    if (body.password !== null && (body.password.length < 4 || body.password.length > MAX_PASSWORD_LENGTH)) {
      return json({ error: "short_password" }, 400);
    }
    await setFolderPassword(node, body.password);
    if (body.password) await unlockFolder(auth.user.sessionId, node, body.password);
    return json({ ok: true });
  }
  if (body.name) {
    if (!node.parentId || badName(body.name)) return json({ error: "bad_name" }, 400);
    const clash = await findChild(auth.user.id, node.parentId, body.name);
    if (clash && clash.id !== node.id) return json({ error: "exists" }, 409);
    await renameNode(node, body.name.trim());
  }
  if (body.parentId) {
    const dest = await requireOwnedNode(auth.user, body.parentId);
    if ("error" in dest) return dest.error;
    if (dest.locked || dest.node.kind !== "folder") return json({ error: "locked" }, 423);
    await moveNode(node, body.parentId);
  }
  const fresh = await getNode(id);
  return json({ node: fresh ? toPublic(fresh, false) : null });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireOwnedNode(auth.user, id);
  if ("error" in access) return access.error;
  if (!access.node.parentId) return json({ error: "root" }, 400);
  if (access.locked) return json({ error: "locked" }, 423);
  await deleteNode(access.node);
  return json({ ok: true });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireOwnedNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file") return json({ error: "not_file" }, 400);
  const bytes = await readFileBytes(access.node);
  return new Response(bytes, {
    headers: {
      "content-type": access.node.mime,
      "cache-control": "private, no-store",
    },
  });
}
