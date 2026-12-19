import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { addFavorite, listFavorites, removeFavorite } from "@/lib/favorites";
import { readJsonObject, readString } from "@/lib/validate";

const NODE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  return json({ favorites: await listFavorites(auth.user.id, auth.user.sessionId) });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const nodeId = readString(body.nodeId) ?? "";
  if (!NODE_ID.test(nodeId)) return json({ error: "invalid" }, 400);
  const access = await requireAccessibleNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  await addFavorite(auth.user.id, access.node.id);
  return json({ ok: true });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const nodeId = new URL(request.url).searchParams.get("nodeId") ?? "";
  if (!NODE_ID.test(nodeId)) return json({ error: "invalid" }, 400);
  await removeFavorite(auth.user.id, nodeId);
  return json({ ok: true });
}
