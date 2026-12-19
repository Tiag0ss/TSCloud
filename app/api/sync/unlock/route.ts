import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { getNode, lockDeviceFolder, unlockDeviceFolder } from "@/lib/nodes";
import { passwordLengthOk } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { readJsonObject, readString } from "@/lib/validate";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const folderId = readString(body.folderId)?.trim() ?? "";
  const password = readString(body.password) ?? "";
  if (!folderId || !passwordLengthOk(password)) return json({ error: "invalid" }, 400);
  const folder = await getNode(folderId);
  if (!folder || folder.ownerId !== auth.user.id || folder.kind !== "folder" || !folder.passwordHash) {
    return json({ error: "not_found" }, 404);
  }
  const attemptKey = `${clientAddress(request)}:device-folder:${folder.id}`;
  if (tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  const ok = await unlockDeviceFolder(auth.user.sessionId, folder, password);
  if (!ok) {
    noteFailure(attemptKey);
    return json({ error: "bad_password" }, 403);
  }
  clearFailures(attemptKey);
  return json({ ok: true });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const folderId = new URL(request.url).searchParams.get("folderId")?.trim() ?? "";
  if (!folderId) return json({ error: "invalid" }, 400);
  const folder = await getNode(folderId);
  if (!folder || folder.ownerId !== auth.user.id) return json({ error: "not_found" }, 404);
  await lockDeviceFolder(auth.user.sessionId, folder.id);
  return json({ ok: true });
}
