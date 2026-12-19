import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { execute, query } from "@/lib/db";
import { json, refuseCrossSite } from "@/lib/http";
import {
  changesSince,
  ensureRoot,
  getNode,
  listAll,
  nodePath,
  toPublic,
} from "@/lib/nodes";
import { passwordLengthOk, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { newToken, currentUser } from "@/lib/session";
import { sha256Hex } from "@/lib/crypto";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const body = (await request.json()) as { username?: string; password?: string; name?: string };
  const username = body.username?.trim() ?? "";
  const password = body.password ?? "";
  const attemptKey = `${clientAddress(request)}:sync:${username}`;
  if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  if (!passwordLengthOk(password)) {
    noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  const rows = await query<RowDataPacket[]>("SELECT id, password_hash FROM users WHERE username = ?", [username]);
  const user = rows[0];
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  clearFailures(attemptKey);
  await ensureRoot(user.id);
  const token = newToken();
  const id = randomUUID();
  await execute(
    "INSERT INTO devices (id, user_id, name, token_hash, cursor_id, created_at) VALUES (?, ?, ?, ?, 0, NOW())",
    [id, user.id, (body.name || "computador").slice(0, 120), sha256Hex(token)],
  );
  return json({ token, deviceId: id });
}

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  const url = new URL(request.url);
  const since = Number(url.searchParams.get("since") || "0");
  const nodes = await listAll(user.id);
  const visible = [];
  for (const node of nodes) {
    if (!node.parentId) continue;
    visible.push({ ...toPublic(node, false), path: await nodePath(node), sha: node.contentSha });
  }
  const changes = await changesSince(user.id, Number.isFinite(since) ? since : 0);
  const cursor = changes.length ? Number(changes[changes.length - 1].id) : since;
  if (url.searchParams.get("ack") === "1") {
    await execute("UPDATE devices SET cursor_id = ? WHERE id = ?", [cursor, user.sessionId]);
  }
  return json({
    cursor,
    changes: changes.map((row) => ({ id: Number(row.id), nodeId: row.node_id, action: row.action })),
    nodes: visible,
  });
}

export async function PATCH(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  const body = (await request.json()) as { cursor?: number };
  await execute("UPDATE devices SET cursor_id = ? WHERE id = ?", [body.cursor ?? 0, user.sessionId]);
  const node = body.cursor ? await getNode(user.id) : null;
  void node;
  return json({ ok: true });
}
