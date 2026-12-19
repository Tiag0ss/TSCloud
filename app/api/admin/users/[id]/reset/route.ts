import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { requestOrigin } from "@/lib/origin";
import { issuePasswordReset } from "@/lib/passwordReset";
import { findUserById } from "@/lib/users";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const target = await findUserById(id);
  if (!target) return json({ error: "not_found" }, 404);
  if (target.disabled) return json({ error: "disabled" }, 400);
  const result = await issuePasswordReset(id, requestOrigin(request));
  if (!result.ok) return json({ error: result.error }, 400);
  return json({ ok: true });
}
