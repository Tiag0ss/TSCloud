import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { passwordLengthOk, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { beginTotpSetup, clearTwoFactor, confirmTotpSetup, consumeSecondFactor, replaceRecoveryCodes, totpEnabled } from "@/lib/twoFactor";
import { requireUserTotp } from "@/lib/settings";
import { findUserById } from "@/lib/users";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  return json({ enabled: await totpEnabled(auth.user.id) });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const record = await findUserById(auth.user.id);
  if (!record) return json({ error: "unauthorized" }, 401);
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  let body: Record<string, unknown>;
  try {
    body = readEncryptedAuthBody(raw);
  } catch {
    return json({ error: "encryption_required" }, 400);
  }
  const action = readString(body.action);
  const attemptKey = `${clientAddress(request)}:totp-setup:${record.id}`;
  if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);

  if (action === "setup") {
    const currentPassword = readString(body.currentPassword) ?? "";
    if (!passwordLengthOk(currentPassword) || currentPassword.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
    if (record.totpEnabled) return json({ error: "enabled" }, 409);
    if (!(await verifyPassword(currentPassword, record.passwordHash))) {
      await noteFailure(attemptKey);
      return json({ error: "credentials" }, 401);
    }
    const setup = await beginTotpSetup(record.id);
    if (!setup) return json({ error: "invalid" }, 400);
    await clearFailures(attemptKey);
    return json(setup);
  }

  if (action === "enable") {
    const code = readString(body.code) ?? "";
    if (record.totpEnabled) return json({ error: "enabled" }, 409);
    const codes = await confirmTotpSetup(record.id, code);
    if (codes === null) return json({ error: "invalid" }, 400);
    if (codes === false) {
      await noteFailure(attemptKey);
      return json({ error: "totp" }, 401);
    }
    await clearFailures(attemptKey);
    return json({ recoveryCodes: codes });
  }

  if (action === "recovery") {
    const currentPassword = readString(body.currentPassword) ?? "";
    const code = readString(body.code) ?? "";
    if (!record.totpEnabled) return json({ error: "invalid" }, 400);
    if (!passwordLengthOk(currentPassword) || currentPassword.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
    if (!(await verifyPassword(currentPassword, record.passwordHash))) {
      await noteFailure(attemptKey);
      return json({ error: "credentials" }, 401);
    }
    if (!(await consumeSecondFactor(record.id, code))) {
      await noteFailure(attemptKey);
      return json({ error: "totp" }, 401);
    }
    const codes = await replaceRecoveryCodes(record.id);
    if (!codes) return json({ error: "invalid" }, 400);
    await clearFailures(attemptKey);
    return json({ recoveryCodes: codes });
  }

  if (action === "disable") {
    const currentPassword = readString(body.currentPassword) ?? "";
    const code = readString(body.code) ?? "";
    if (!record.totpEnabled) return json({ error: "invalid" }, 400);
    if (record.role === "admin" || (await requireUserTotp())) {
      return json({ error: "totp_required_policy" }, 403);
    }
    if (!passwordLengthOk(currentPassword) || currentPassword.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
    if (!(await verifyPassword(currentPassword, record.passwordHash))) {
      await noteFailure(attemptKey);
      return json({ error: "credentials" }, 401);
    }
    if (!(await consumeSecondFactor(record.id, code))) {
      await noteFailure(attemptKey);
      return json({ error: "totp" }, 401);
    }
    await clearFailures(attemptKey);
    await clearTwoFactor(record.id);
    return json({ ok: true });
  }

  return json({ error: "invalid" }, 400);
}
