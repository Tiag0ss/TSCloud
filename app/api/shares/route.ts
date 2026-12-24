import { randomBytes } from "node:crypto";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { requireOwnedNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { noteShare } from "@/lib/nodes";
import { shareBlocked } from "@/lib/vault";
import { deleteShare, insertShare, listShares } from "@/lib/shares";
import { isShareLinkDays, shareLinkDays } from "@/lib/settings";
import { readJsonObject, readNumber, readString } from "@/lib/validate";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const nodeId = new URL(request.url).searchParams.get("nodeId");
  if (!nodeId) return json({ error: "missing" }, 400);
  const access = await requireOwnedNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  return json({ shares: await listShares(nodeId, auth.user.id), defaultExpiresDays: await shareLinkDays() });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  let body = raw;
  if (raw.encryptedPayload || typeof raw.password === "string") {
    try {
      body = readEncryptedAuthBody(raw);
    } catch {
      return json({ error: "encryption_required" }, 400);
    }
  }
  const nodeId = readString(body.nodeId);
  const permission = readString(body.permission);
  const password = readString(body.password);
  const expiresDays = body.expiresDays === undefined ? await shareLinkDays() : readNumber(body.expiresDays);
  if (!nodeId || (permission !== "read" && permission !== "edit")) return json({ error: "invalid" }, 400);
  if (expiresDays === undefined || !isShareLinkDays(expiresDays)) return json({ error: "invalid" }, 400);
  const access = await requireOwnedNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  if (access.locked) return json({ error: "locked" }, 423);
  if (await shareBlocked(access.node)) return json({ error: "vault_share" }, 403);
  const token = randomBytes(24).toString("hex");
  if (password && (password.length < 8 || password.length > MAX_PASSWORD_LENGTH)) return json({ error: "short_password" }, 400);
  const passwordHash = password ? await hashPassword(password) : null;
  await insertShare({
    token,
    nodeId,
    ownerId: auth.user.id,
    permission,
    passwordHash,
    expiresAt: expiresDays > 0 ? new Date(Date.now() + expiresDays * 24 * 60 * 60 * 1000).toISOString() : null,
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
