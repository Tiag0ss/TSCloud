import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { getNode, toPublic } from "@/lib/nodes";
import { purgeTrashNode, restoreNode } from "@/lib/trash";
import { readJsonObject, readString } from "@/lib/validate";

async function ownedTrash(userId: string, id: string) {
  const node = await getNode(id);
  if (!node || node.ownerId !== userId || !node.trashedAt) return null;
  return node;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const node = await ownedTrash(auth.user.id, id);
  if (!node) return json({ error: "not_found" }, 404);
  const body = await readJsonObject(request);
  const nameHash = body ? readString(body.nameHash) : undefined;
  const restored = await restoreNode(node, nameHash);
  if (!restored) return json({ error: node.nameSealed ? "vault_required" : "invalid" }, node.nameSealed ? 400 : 409);
  return json({ node: toPublic(restored, false) });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const node = await ownedTrash(auth.user.id, id);
  if (!node) return json({ error: "not_found" }, 404);
  await purgeTrashNode(node);
  return json({ ok: true });
}
