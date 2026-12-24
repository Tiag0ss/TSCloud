import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { touchSession } from "@/lib/session";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  await touchSession(auth.user.sessionId);
  return json({ ok: true });
}
