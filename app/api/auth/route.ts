import { randomUUID } from "node:crypto";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { SESSION_COOKIE, MAX_PASSWORD_LENGTH, SESSION_TTL_DAYS } from "@/lib/config";
import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { refuseIfMasterUnavailable } from "@/lib/masterKey";
import { isUsername, looksLikeEmail, normalizeEmail } from "@/lib/identity";
import { ensureRoot } from "@/lib/nodes";
import { hashPassword, passwordNeedsRehash, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { requestIsHttps } from "@/lib/proxy";
import { migrate } from "@/lib/schema";
import { createSession, currentUser, destroySession } from "@/lib/session";
import { consumeSecondFactor, createLoginChallenge, deleteLoginChallenge, readLoginChallenge } from "@/lib/twoFactor";
import { allowRegistration, requireUserTotp } from "@/lib/settings";
import { alertFailedLogin, clearFailedLoginAlert } from "@/lib/alerts";
import { totpSetupRequired } from "@/lib/totpPolicy";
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
  updatePasswordHash,
  usernameTaken,
  userStorageBytes,
} from "@/lib/users";
import { readJsonObject, readString } from "@/lib/validate";

function publicUser(user: { id: string; username: string; role: "user" | "admin"; email: string | null; totpEnabled?: boolean }) {
  return { id: user.id, username: user.username, role: user.role, email: user.email, totpEnabled: Boolean(user.totpEnabled) };
}

function sessionCookie(request: Request, value: string, maxAge: number) {
  const https = requestIsHttps(request);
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
  const registrationOpen = (await countUsers()) === 0 || (await allowRegistration());
  if (!user) return json({ user: null, registrationOpen });
  const record = await findUserById(user.id);
  if (!record) return json({ user: null, registrationOpen });
  return json({
    user: {
      ...publicUser(record),
      storageBytes: await userStorageBytes(record.id),
      quotaBytes: record.quotaBytes,
      totpEnabled: record.totpEnabled,
      totpSetupRequired: await totpSetupRequired(record.id),
      totpDisableLocked: record.role === "admin" || (await requireUserTotp()),
    },
    registrationOpen,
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

  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;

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
      if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
      if (!(await verifyPassword(currentPassword, record.passwordHash))) {
        await noteFailure(attemptKey);
        return json({ error: "credentials" }, 401);
      }
      await clearFailures(attemptKey);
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
    if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    if (!(await verifyPassword(currentPassword, record.passwordHash))) {
      await noteFailure(attemptKey);
      return json({ error: "credentials" }, 401);
    }
    await clearFailures(attemptKey);
    await setUserPassword(record.id, await hashPassword(nextPassword), auth.user.sessionId);
    return json({ ok: true });
  }
  if (action === "totp") {
    const challenge = readString(body.challenge)?.trim() ?? "";
    const code = readString(body.code) ?? "";
    const pending = await readLoginChallenge(challenge, "web");
    if (!pending) return json({ error: "invalid" }, 400);
    const attemptKey = `${clientAddress(request)}:totp:${pending.userId}`;
    if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    const record = await findUserById(pending.userId);
    if (!record || record.disabled || !record.totpEnabled) {
      await deleteLoginChallenge(challenge);
      return json({ error: "credentials" }, 401);
    }
    if (await isUserLocked(record.id)) {
      await noteFailure(attemptKey);
      return json({ error: "locked" }, 403);
    }
    if (!(await consumeSecondFactor(record.id, code))) {
      await noteFailure(attemptKey);
      await alertFailedLogin(record, clientAddress(request));
      return json({ error: "totp" }, 401);
    }
    await clearFailures(attemptKey);
    await clearLoginFailures(record.id);
    await clearFailedLoginAlert(record.id);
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
    const firstAccount = (await countUsers()) === 0;
    if (!firstAccount && !(await allowRegistration())) return json({ error: "registration_closed" }, 403);
    const attemptKey = `${clientAddress(request)}:register:${username}`;
    if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    if (await usernameTaken(username)) {
      await noteFailure(attemptKey);
      return json({ error: "taken" }, 409);
    }
    if (await emailTaken(email)) {
      await noteFailure(attemptKey);
      return json({ error: "email_taken" }, 409);
    }
    const id = randomUUID();
    const role = (await countUsers()) === 0 ? "admin" : "user";
    await insertUser(id, username, email, await hashPassword(password), role);
    await ensureRoot(id);
    await clearFailures(attemptKey);
    return issue(request, id, username, role, email, false);
  }
  if (!isUsername(username) && !(looksLikeEmail(username) && normalizeEmail(username))) {
    return json({ error: "invalid" }, 400);
  }
  const attemptKey = `${clientAddress(request)}:login:${username.toLowerCase()}`;
  if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  const row = await findUserByLogin(username);
  if (!row) {
    await noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  if (await isUserLocked(row.id)) {
    await noteFailure(attemptKey);
    return json({ error: "locked" }, 403);
  }
  if (!(await verifyPassword(password, row.passwordHash))) {
    await noteFailure(attemptKey);
    await noteLoginFailure(row.id);
    await alertFailedLogin(row, clientAddress(request));
    return json({ error: "credentials" }, 401);
  }
  if (row.disabled) {
    await noteFailure(attemptKey);
    return json({ error: "disabled" }, 403);
  }
  await clearFailures(attemptKey);
  await clearLoginFailures(row.id);
  await clearFailedLoginAlert(row.id);
  if (passwordNeedsRehash(row.passwordHash)) {
    await updatePasswordHash(row.id, await hashPassword(password));
  }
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
  const res = json({ user: { id, username, role, email, totpEnabled, totpSetupRequired: await totpSetupRequired(id) } });
  res.headers.append("set-cookie", sessionCookie(request, session.token, SESSION_TTL_DAYS * 24 * 60 * 60));
  return res;
}
