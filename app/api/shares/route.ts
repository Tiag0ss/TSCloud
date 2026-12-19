import { randomBytes } from "node:crypto";
import { requireOwnedNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { noteShare } from "@/lib/nodes";
import { deleteShare, insertShare, listShares } from "@/lib/shares";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const nodeId = new URL(request.url).searchParams.get("nodeId");
  if (!nodeId) return json({ error: "missing" }, 400);
  const access = await requireOwnedNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  return json({ shares: await listShares(nodeId, auth.user.id) });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const nodeId = readString(body.nodeId);
  const permission = readString(body.permission);
  const password = readString(body.password);
  if (!nodeId || (permission !== "read" && permission !== "edit")) return json({ error: "invalid" }, 400);
  const access = await requireOwnedNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  if (access.locked) return json({ error: "locked" }, 423);
  const token = randomBytes(24).toString("hex");
  if (password && password.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
  const passwordHash = password ? await hashPassword(password) : null;
  await insertShare({
    token,
    nodeId,
    ownerId: auth.user.id,
    permission,
    passwordHash,
  });
  await noteShare(access.node);
  return json({ token, permission });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  await deleteShare(token, auth.user.id);
  return json({ ok: true });
}
