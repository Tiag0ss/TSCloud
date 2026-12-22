import { randomUUID } from "node:crypto";
import { json, refuseCrossSite } from "@/lib/http";
import { ensureRoot } from "@/lib/nodes";
import { passwordLengthOk, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { newToken, currentUser } from "@/lib/session";
import { sha256Hex } from "@/lib/crypto";
import { insertDevice, updateDeviceCursor } from "@/lib/devices";
import { consumeSecondFactor, createLoginChallenge, deleteLoginChallenge, readLoginChallenge } from "@/lib/twoFactor";
import { findUserById, findUserByLogin } from "@/lib/users";
import { listProtectedFolders, listSkippedFolders, listSyncNodes, visibleSyncChanges } from "@/lib/sync";
import { readJsonObject, readNumber, readString } from "@/lib/validate";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const username = readString(body.username)?.trim() ?? "";
  const password = readString(body.password) ?? "";
  const name = readString(body.name);
  const challenge = readString(body.challenge)?.trim() ?? "";
  const totp = readString(body.totp) ?? "";
  if (challenge) {
    const pending = await readLoginChallenge(challenge, "sync");
    if (!pending) return json({ error: "invalid" }, 400);
    const attemptKey = `${clientAddress(request)}:totp:${pending.userId}`;
    if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    const user = await findUserById(pending.userId);
    if (!user || user.disabled || !user.totpEnabled) {
      await deleteLoginChallenge(challenge);
      return json({ error: "credentials" }, 401);
    }
    if (!(await consumeSecondFactor(user.id, totp))) {
      noteFailure(attemptKey);
      return json({ error: "totp" }, 401);
    }
    clearFailures(attemptKey);
    await deleteLoginChallenge(challenge);
    await ensureRoot(user.id);
    const token = newToken();
    const id = randomUUID();
    await insertDevice(id, user.id, (pending.deviceName || name || "computador").slice(0, 120), sha256Hex(token));
    return json({ token, deviceId: id });
  }
  const attemptKey = `${clientAddress(request)}:sync:${username}`;
  if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  if (!passwordLengthOk(password)) {
    noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  const user = await findUserByLogin(username);
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    noteFailure(attemptKey);
    return json({ error: "credentials" }, 401);
  }
  if (user.disabled) {
    noteFailure(attemptKey);
    return json({ error: "disabled" }, 403);
  }
  clearFailures(attemptKey);
  if (user.totpEnabled) {
    const next = await createLoginChallenge(user.id, "sync", (name || "computador").slice(0, 120));
    return json({ error: "totp_required", challenge: next }, 401);
  }
  await ensureRoot(user.id);
  const token = newToken();
  const id = randomUUID();
  await insertDevice(id, user.id, (name || "computador").slice(0, 120), sha256Hex(token));
  return json({ token, deviceId: id });
}

export async function GET(request: Request) {
  const user = await currentUser(request);
  if (!user) return json({ error: "unauthorized" }, 401);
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
  const user = await currentUser(request);
  if (!user) return json({ error: "unauthorized" }, 401);
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  await updateDeviceCursor(user.sessionId, readNumber(body.cursor) ?? 0);
  return json({ ok: true });
}
