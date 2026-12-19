import { randomUUID } from "node:crypto";
import { SESSION_COOKIE, MAX_PASSWORD_LENGTH } from "@/lib/config";
import { json, refuseCrossSite } from "@/lib/http";
import { ensureRoot } from "@/lib/nodes";
import { hashPassword, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { createSession, currentUser, destroySession } from "@/lib/session";
import { countUsers, findUserByUsername, insertUser, usernameTaken } from "@/lib/users";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ user: null });
  return json({ user: { id: user.id, username: user.username, role: user.role } });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const action = readString(body.action);
  const username = readString(body.username)?.trim() ?? "";
  const password = readString(body.password) ?? "";
  if (action === "logout") {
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
  const attemptKey = `${clientAddress(request)}:${action === "register" ? "register" : "login"}:${username}`;
  if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  if (action === "register") {
    if (await usernameTaken(username)) {
      noteFailure(attemptKey);
      return json({ error: "taken" }, 409);
    }
    const id = randomUUID();
    const role = (await countUsers()) === 0 ? "admin" : "user";
    await insertUser(id, username, await hashPassword(password), role);
    await ensureRoot(id);
    clearFailures(attemptKey);
    return issue(id, username, role);
  }
  const row = await findUserByUsername(username);
  if (!row || !(await verifyPassword(password, row.passwordHash))) {
    noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  if (row.disabled) {
    noteFailure(attemptKey);
    return json({ error: "disabled" }, 403);
  }
  clearFailures(attemptKey);
  await ensureRoot(row.id);
  return issue(row.id, row.username, row.role);
}

async function issue(id: string, username: string, role: "user" | "admin") {
  const session = await createSession(id);
  const res = json({ user: { id, username, role } });
  res.headers.append(
    "set-cookie",
    `${SESSION_COOKIE}=${session.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`,
  );
  return res;
}
