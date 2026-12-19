import { randomUUID } from "node:crypto";
import { SESSION_COOKIE, MAX_PASSWORD_LENGTH } from "@/lib/config";
import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { isUsername, looksLikeEmail, normalizeEmail } from "@/lib/identity";
import { ensureRoot } from "@/lib/nodes";
import { hashPassword, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { createSession, currentUser, destroySession } from "@/lib/session";
import { countUsers, emailTaken, findUserById, findUserByLogin, insertUser, setUserEmail, usernameTaken } from "@/lib/users";
import { readJsonObject, readString } from "@/lib/validate";

function publicUser(user: { id: string; username: string; role: "user" | "admin"; email: string | null }) {
  return { id: user.id, username: user.username, role: user.role, email: user.email };
}

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ user: null });
  const record = await findUserById(user.id);
  if (!record) return json({ user: null });
  return json({ user: publicUser(record) });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const action = readString(body.action);
  if (action === "logout") {
    const cookie = request.headers.get("cookie") ?? "";
    const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
    await destroySession(match?.[1]);
    const res = json({ ok: true });
    res.headers.append("set-cookie", `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return res;
  }
  if (action === "email") {
    const auth = await requireUser(request);
    if ("error" in auth) return auth.error;
    const record = await findUserById(auth.user.id);
    if (!record) return json({ error: "unauthorized" }, 401);
    if (record.email) return json({ error: "invalid" }, 400);
    const email = normalizeEmail(readString(body.email) ?? "");
    if (!email) return json({ error: "invalid" }, 400);
    if (await emailTaken(email, record.id)) return json({ error: "email_taken" }, 409);
    await setUserEmail(record.id, email);
    return json({ user: publicUser({ ...record, email }) });
  }
  const username = readString(body.username)?.trim() ?? "";
  const password = readString(body.password) ?? "";
  if (password.length < 8 || password.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
  if (action === "register") {
    const email = normalizeEmail(readString(body.email) ?? "");
    if (!isUsername(username) || !email) return json({ error: "invalid" }, 400);
    const attemptKey = `${clientAddress(request)}:register:${username}`;
    if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    if (await usernameTaken(username)) {
      noteFailure(attemptKey);
      return json({ error: "taken" }, 409);
    }
    if (await emailTaken(email)) {
      noteFailure(attemptKey);
      return json({ error: "email_taken" }, 409);
    }
    const id = randomUUID();
    const role = (await countUsers()) === 0 ? "admin" : "user";
    await insertUser(id, username, email, await hashPassword(password), role);
    await ensureRoot(id);
    clearFailures(attemptKey);
    return issue(id, username, role, email);
  }
  if (!isUsername(username) && !(looksLikeEmail(username) && normalizeEmail(username))) {
    return json({ error: "invalid" }, 400);
  }
  const attemptKey = `${clientAddress(request)}:login:${username.toLowerCase()}`;
  if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  const row = await findUserByLogin(username);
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
  return issue(row.id, row.username, row.role, row.email);
}

async function issue(id: string, username: string, role: "user" | "admin", email: string | null) {
  const session = await createSession(id);
  const res = json({ user: { id, username, role, email } });
  res.headers.append(
    "set-cookie",
    `${SESSION_COOKIE}=${session.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`,
  );
  return res;
}
