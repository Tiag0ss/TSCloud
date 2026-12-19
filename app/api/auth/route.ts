import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { SESSION_COOKIE } from "@/lib/config";
import { execute, query } from "@/lib/db";
import { json, refuseCrossSite } from "@/lib/http";
import { ensureRoot } from "@/lib/nodes";
import { hashPassword, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { migrate } from "@/lib/schema";
import { createSession, currentUser, destroySession } from "@/lib/session";

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ user: null });
  return json({ user: { id: user.id, username: user.username } });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const body = (await request.json()) as { action?: string; username?: string; password?: string };
  const username = body.username?.trim() ?? "";
  const password = body.password ?? "";
  if (body.action === "logout") {
    const cookie = request.headers.get("cookie") ?? "";
    const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
    await destroySession(match?.[1]);
    const res = json({ ok: true });
    res.headers.append("set-cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return res;
  }
  if (!/^[a-zA-Z0-9._-]{3,64}$/.test(username) || password.length < 8 || password.length > MAX_PASSWORD_LENGTH) {
    return json({ error: "invalid" }, 400);
  }
  const attemptKey = `${clientAddress(request)}:${body.action === "register" ? "register" : "login"}:${username}`;
  if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  if (body.action === "register") {
    const existing = await query<RowDataPacket[]>("SELECT id FROM users WHERE username = ?", [username]);
    if (existing[0]) {
      noteFailure(attemptKey);
      return json({ error: "taken" }, 409);
    }
    const id = randomUUID();
    await execute("INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, NOW())", [
      id,
      username,
      await hashPassword(password),
    ]);
    await ensureRoot(id);
    clearFailures(attemptKey);
    return issue(id, username);
  }
  const rows = await query<RowDataPacket[]>("SELECT id, username, password_hash FROM users WHERE username = ?", [username]);
  const row = rows[0];
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  clearFailures(attemptKey);
  await ensureRoot(row.id);
  return issue(row.id, row.username);
}

async function issue(id: string, username: string) {
  const session = await createSession(id);
  const res = json({ user: { id, username } });
  res.headers.append(
    "set-cookie",
    `${SESSION_COOKIE}=${session.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`,
  );
  return res;
}
