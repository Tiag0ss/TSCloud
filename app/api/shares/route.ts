import { randomBytes } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { execute, query } from "@/lib/db";
import { requireOwnedNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { hashPassword } from "@/lib/password";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const nodeId = new URL(request.url).searchParams.get("nodeId");
  if (!nodeId) return json({ error: "missing" }, 400);
  const access = await requireOwnedNode(auth.user, nodeId);
  if ("error" in access) return access.error;
  const rows = await query<RowDataPacket[]>(
    "SELECT token, permission, password_hash IS NOT NULL AS has_password FROM share_links WHERE node_id = ? AND owner_id = ?",
    [nodeId, auth.user.id],
  );
  return json({
    shares: rows.map((row) => ({
      token: row.token,
      permission: row.permission,
      hasPassword: Boolean(row.has_password),
    })),
  });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = (await request.json()) as { nodeId?: string; permission?: string; password?: string };
  if (!body.nodeId || (body.permission !== "read" && body.permission !== "edit")) return json({ error: "invalid" }, 400);
  const access = await requireOwnedNode(auth.user, body.nodeId);
  if ("error" in access) return access.error;
  if (access.locked) return json({ error: "locked" }, 423);
  const token = randomBytes(24).toString("hex");
  if (body.password && body.password.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
  const passwordHash = body.password ? await hashPassword(body.password) : null;
  await execute(
    "INSERT INTO share_links (token, node_id, owner_id, permission, password_hash, created_at) VALUES (?, ?, ?, ?, ?, NOW())",
    [token, body.nodeId, auth.user.id, body.permission, passwordHash],
  );
  return json({ token, permission: body.permission });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  await execute("DELETE FROM share_links WHERE token = ? AND owner_id = ?", [token, auth.user.id]);
  return json({ ok: true });
}
