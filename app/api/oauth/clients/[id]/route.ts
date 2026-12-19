import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { deleteOauthClient } from "@/lib/oauth";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const ok = await deleteOauthClient(auth.user.id, id);
  if (!ok) return json({ error: "not_found" }, 404);
  return json({ ok: true });
}
