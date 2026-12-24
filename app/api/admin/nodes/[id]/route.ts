import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { getNode, isDriveRoot, setFolderPassword } from "@/lib/nodes";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const node = await getNode(id);
  if (!node || node.kind !== "folder" || isDriveRoot(node) || node.trashedAt) return json({ error: "not_found" }, 404);
  if (!node.passwordHash && !node.vaultVerifier) return json({ error: "not_protected" }, 400);
  if (node.vaultVerifier) return json({ error: "vault_unrecoverable" }, 403);
  await setFolderPassword(node, null);
  return json({ ok: true });
}
