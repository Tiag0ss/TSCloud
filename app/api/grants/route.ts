import { requireOwnedNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { noteShare } from "@/lib/nodes";
import { shareBlocked } from "@/lib/vault";
import { deleteGrant, listIncomingGrants, listOutgoingGrants, upsertGrant } from "@/lib/grants";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const nodeId = new URL(request.url).searchParams.get("nodeId");
  if (!nodeId) return json({ grants: await listIncomingGrants(auth.user.id) });
  const access = await requireOwnedNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  return json({ grants: await listOutgoingGrants(nodeId, auth.user.id) });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const nodeId = readString(body.nodeId);
  const username = readString(body.username)?.trim() ?? "";
  const permission = readString(body.permission);
  if (!nodeId || !username || (permission !== "read" && permission !== "edit")) return json({ error: "invalid" }, 400);
  const access = await requireOwnedNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  if (access.locked) return json({ error: "locked" }, 423);
  if (await shareBlocked(access.node)) return json({ error: "vault_share" }, 403);
  const grant = await upsertGrant(access.node, username, permission);
  if ("error" in grant) {
    if (grant.error === "missing") return json({ error: "missing" }, 404);
    if (grant.error === "self") return json({ error: "self" }, 400);
    return json({ error: "invalid" }, 400);
  }
  await noteShare(access.node);
  return json({ grant });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!id) return json({ error: "missing" }, 400);
  await deleteGrant(id, auth.user.id);
  return json({ ok: true });
}
