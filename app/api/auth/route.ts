import { randomUUID } from "node:crypto";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { SESSION_COOKIE, MAX_PASSWORD_LENGTH } from "@/lib/config";
import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { isUsername, looksLikeEmail, normalizeEmail } from "@/lib/identity";
import { ensureRoot } from "@/lib/nodes";
import { hashPassword, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { createSession, currentUser, destroySession } from "@/lib/session";
import { consumeSecondFactor, createLoginChallenge, deleteLoginChallenge, readLoginChallenge } from "@/lib/twoFactor";
import {
  clearLoginFailures,
  countUsers,
  emailTaken,
  findUserById,
  findUserByLogin,
  insertUser,
  isUserLocked,
  noteLoginFailure,
  setUserEmail,
  setUserPassword,
  usernameTaken,
  userStorageBytes,
} from "@/lib/users";
import { readJsonObject, readString } from "@/lib/validate";

function publicUser(user: { id: string; username: string; role: "user" | "admin"; email: string | null; totpEnabled?: boolean }) {
  return { id: user.id, username: user.username, role: user.role, email: user.email, totpEnabled: Boolean(user.totpEnabled) };
}

function sessionCookie(request: Request, value: string, maxAge: number) {
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const https = forwarded ? forwarded === "https" : new URL(request.url).protocol === "https:";
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? "; Secure" : ""}`;
}

function sessionMeta(request: Request) {
  return {
    userAgent: request.headers.get("user-agent"),
    ip: clientAddress(request),
  };
}

function decryptBody(body: Record<string, unknown>) {
  try {
    return readEncryptedAuthBody(body);
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ user: null });
  const record = await findUserById(user.id);
  if (!record) return json({ user: null });
  return json({
    user: {
      ...publicUser(record),
      storageBytes: await userStorageBytes(record.id),
      quotaBytes: record.quotaBytes,
      totpEnabled: record.totpEnabled,
    },
  });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);

  const actionHint = readString(raw.action);
  if (actionHint === "logout") {
    const cookie = request.headers.get("cookie") ?? "";
    const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
    await destroySession(match?.[1]);
    const res = json({ ok: true });
    res.headers.append("set-cookie", sessionCookie(request, "", 0));
    return res;
  }

  const body = decryptBody(raw);
  if (!body) return json({ error: "encryption_required" }, 400);
  const action = readString(body.action) || actionHint;

  if (action === "email") {
    const auth = await requireUser(request);
    if ("error" in auth) return auth.error;
    const record = await findUserById(auth.user.id);
    if (!record) return json({ error: "unauthorized" }, 401);
    const email = normalizeEmail(readString(body.email) ?? "");
    if (!email) return json({ error: "invalid" }, 400);
    if (record.email === email) return json({ user: publicUser(record) });
    if (record.email) {
      const currentPassword = readString(body.currentPassword) ?? "";
      const attemptKey = `${clientAddress(request)}:email:${record.id}`;
      if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
      if (!(await verifyPassword(currentPassword, record.passwordHash))) {
        noteFailure(attemptKey);
        return json({ error: "credentials" }, 401);
      }
      clearFailures(attemptKey);
    }
    if (await emailTaken(email, record.id)) return json({ error: "email_taken" }, 409);
    await setUserEmail(record.id, email);
    return json({ user: publicUser({ ...record, email }) });
  }
  if (action === "password") {
    const auth = await requireUser(request);
    if ("error" in auth) return auth.error;
    const record = await findUserById(auth.user.id);
    if (!record) return json({ error: "unauthorized" }, 401);
    const currentPassword = readString(body.currentPassword) ?? "";
    const nextPassword = readString(body.password) ?? "";
    if (nextPassword.length < 8 || nextPassword.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
    const attemptKey = `${clientAddress(request)}:password:${record.id}`;
    if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    if (!(await verifyPassword(currentPassword, record.passwordHash))) {
      noteFailure(attemptKey);
      return json({ error: "credentials" }, 401);
    }
    clearFailures(attemptKey);
    await setUserPassword(record.id, await hashPassword(nextPassword), auth.user.sessionId);
    return json({ ok: true });
  }
  if (action === "totp") {
    const challenge = readString(body.challenge)?.trim() ?? "";
    const code = readString(body.code) ?? "";
    const pending = await readLoginChallenge(challenge, "web");
    if (!pending) return json({ error: "invalid" }, 400);
    const attemptKey = `${clientAddress(request)}:totp:${pending.userId}`;
    if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    const record = await findUserById(pending.userId);
    if (!record || record.disabled || !record.totpEnabled) {
      await deleteLoginChallenge(challenge);
      return json({ error: "credentials" }, 401);
    }
    if (await isUserLocked(record.id)) {
      noteFailure(attemptKey);
      return json({ error: "locked" }, 403);
    }
    if (!(await consumeSecondFactor(record.id, code))) {
      noteFailure(attemptKey);
      return json({ error: "totp" }, 401);
    }
    clearFailures(attemptKey);
    await clearLoginFailures(record.id);
    await deleteLoginChallenge(challenge);
    await ensureRoot(record.id);
    return issue(request, record.id, record.username, record.role, record.email, record.totpEnabled);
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
    return issue(request, id, username, role, email, false);
  }
  if (!isUsername(username) && !(looksLikeEmail(username) && normalizeEmail(username))) {
    return json({ error: "invalid" }, 400);
  }
  const attemptKey = `${clientAddress(request)}:login:${username.toLowerCase()}`;
  if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  const row = await findUserByLogin(username);
  if (!row) {
    noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  if (await isUserLocked(row.id)) {
    noteFailure(attemptKey);
    return json({ error: "locked" }, 403);
  }
  if (!(await verifyPassword(password, row.passwordHash))) {
    noteFailure(attemptKey);
    await noteLoginFailure(row.id);
    return json({ error: "credentials" }, 401);
  }
  if (row.disabled) {
    noteFailure(attemptKey);
    return json({ error: "disabled" }, 403);
  }
  clearFailures(attemptKey);
  await clearLoginFailures(row.id);
  if (row.totpEnabled) {
    const challenge = await createLoginChallenge(row.id, "web", null);
    return json({ totpRequired: true, challenge });
  }
  await ensureRoot(row.id);
  return issue(request, row.id, row.username, row.role, row.email, row.totpEnabled);
}

async function issue(
  request: Request,
  id: string,
  username: string,
  role: "user" | "admin",
  email: string | null,
  totpEnabled: boolean,
) {
  const session = await createSession(id, sessionMeta(request));
  const res = json({ user: { id, username, role, email, totpEnabled } });
  res.headers.append("set-cookie", sessionCookie(request, session.token, 30 * 24 * 60 * 60));
  return res;
}
