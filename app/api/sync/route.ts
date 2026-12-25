import { randomUUID } from "node:crypto";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { json, refuseCrossSite } from "@/lib/http";
import { refuseIfMasterUnavailable } from "@/lib/masterKey";
import { ensureRoot } from "@/lib/nodes";
import { hashPassword, passwordLengthOk, passwordNeedsRehash, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { newToken, currentUser } from "@/lib/session";
import { sha256Hex } from "@/lib/crypto";
import { alertFailedLogin, alertNewSyncDevice, clearFailedLoginAlert } from "@/lib/alerts";
import { insertDevice, updateDeviceCursor } from "@/lib/devices";
import { totpSetupRequired } from "@/lib/totpPolicy";
import { consumeSecondFactor, createLoginChallenge, deleteLoginChallenge, readLoginChallenge } from "@/lib/twoFactor";
import { clearLoginFailures, findUserById, findUserByLogin, isUserLocked, noteLoginFailure, updatePasswordHash } from "@/lib/users";
import { listProtectedFolders, listSkippedFolders, listSyncNodes, visibleSyncChanges } from "@/lib/sync";
import { readJsonObject, readNumber, readString } from "@/lib/validate";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  await migrate();
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  let body: Record<string, unknown>;
  try {
    body = readEncryptedAuthBody(raw);
  } catch {
    return json({ error: "encryption_required" }, 400);
  }
  const username = readString(body.username)?.trim() ?? "";
  const password = readString(body.password) ?? "";
  const name = readString(body.name);
  const challenge = readString(body.challenge)?.trim() ?? "";
  const totp = readString(body.totp) ?? "";
  const ip = clientAddress(request);
  if (challenge) {
    const pending = await readLoginChallenge(challenge, "sync");
    if (!pending) return json({ error: "invalid" }, 400);
    const attemptKey = `${ip}:totp:${pending.userId}`;
    if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    const user = await findUserById(pending.userId);
    if (!user || user.disabled || !user.totpEnabled) {
      await deleteLoginChallenge(challenge);
      return json({ error: "credentials" }, 401);
    }
    if (await isUserLocked(user.id)) {
      await noteFailure(attemptKey);
      return json({ error: "locked" }, 403);
    }
    if (!(await consumeSecondFactor(user.id, totp))) {
      await noteFailure(attemptKey);
      await alertFailedLogin(user, ip);
      return json({ error: "totp" }, 401);
    }
    await clearFailures(attemptKey);
    await clearLoginFailures(user.id);
    await clearFailedLoginAlert(user.id);
    await deleteLoginChallenge(challenge);
    if (await totpSetupRequired(user.id)) return json({ error: "totp_setup_required" }, 403);
    await ensureRoot(user.id);
    const token = newToken();
    const id = randomUUID();
    const deviceName = (pending.deviceName || name || "computador").slice(0, 120);
    await insertDevice(id, user.id, deviceName, sha256Hex(token), { ip });
    await alertNewSyncDevice(user, deviceName, ip);
    return json({ token, deviceId: id });
  }
  const attemptKey = `${ip}:sync:${username}`;
  if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  if (!passwordLengthOk(password)) {
    await noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  const user = await findUserByLogin(username);
  if (!user) {
    await noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  if (await isUserLocked(user.id)) {
    await noteFailure(attemptKey);
    return json({ error: "locked" }, 403);
  }
  if (!(await verifyPassword(password, user.passwordHash))) {
    await noteFailure(attemptKey);
    await noteLoginFailure(user.id);
    await alertFailedLogin(user, ip);
    return json({ error: "credentials" }, 401);
  }
  if (user.disabled) {
    await noteFailure(attemptKey);
    return json({ error: "disabled" }, 403);
  }
  await clearFailures(attemptKey);
  await clearLoginFailures(user.id);
  await clearFailedLoginAlert(user.id);
  if (passwordNeedsRehash(user.passwordHash)) {
    await updatePasswordHash(user.id, await hashPassword(password));
  }
  if (user.totpEnabled) {
    const next = await createLoginChallenge(user.id, "sync", (name || "computador").slice(0, 120));
    return json({ error: "totp_required", challenge: next }, 401);
  }
  if (await totpSetupRequired(user.id)) return json({ error: "totp_setup_required" }, 403);
  await ensureRoot(user.id);
  const token = newToken();
  const id = randomUUID();
  const deviceName = (name || "computador").slice(0, 120);
  await insertDevice(id, user.id, deviceName, sha256Hex(token), { ip });
  await alertNewSyncDevice(user, deviceName, ip);
  return json({ token, deviceId: id });
}

export async function GET(request: Request) {
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (await totpSetupRequired(user.id)) return json({ error: "totp_setup_required" }, 403);
  const url = new URL(request.url);
  const since = Number(url.searchParams.get("since") || "0");
  const root = await ensureRoot(user.id);
  const nodes = await listSyncNodes(user.id, user.sessionId);
  const skipped = await listSkippedFolders(user.id, user.sessionId);
  const folders = await listProtectedFolders(user.id, user.sessionId);
  const { cursor, changes } = await visibleSyncChanges(user.id, Number.isFinite(since) ? since : 0, user.sessionId);
  if (url.searchParams.get("ack") === "1") {
    await updateDeviceCursor(user.sessionId, cursor);
  }
  return json({ cursor, changes, nodes, skipped, protected: folders, rootId: root.id });
}

export async function PATCH(request: Request) {
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (await totpSetupRequired(user.id)) return json({ error: "totp_setup_required" }, 403);
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  await updateDeviceCursor(user.sessionId, readNumber(body.cursor) ?? 0);
  return json({ ok: true });
}
