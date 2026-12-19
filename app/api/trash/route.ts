import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { emptyTrash, listTrash } from "@/lib/trash";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  return json({ items: await listTrash(auth.user.id, auth.user.sessionId) });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  await emptyTrash(auth.user.id);
  return json({ ok: true });
}
