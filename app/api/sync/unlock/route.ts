import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { folderProtected, getNode, lockDeviceFolder, unlockDeviceFolder, unlockDeviceVault } from "@/lib/nodes";
import { passwordLengthOk } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { readJsonObject, readString } from "@/lib/validate";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  let body: Record<string, unknown>;
  try {
    body = readEncryptedAuthBody(raw);
  } catch {
    return json({ error: "encryption_required" }, 400);
  }
  const folderId = readString(body.folderId)?.trim() ?? "";
  const password = readString(body.password) ?? "";
  const authKey = readString(body.authKey) ?? "";
  if (!folderId || (!authKey && !passwordLengthOk(password))) return json({ error: "invalid" }, 400);
  const folder = await getNode(folderId);
  if (!folder || folder.ownerId !== auth.user.id || folder.kind !== "folder" || !folderProtected(folder)) {
    return json({ error: "not_found" }, 404);
  }
  const attemptKey = `${clientAddress(request)}:device-folder:${folder.id}`;
  if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  const ok = folder.vaultVerifier
    ? await unlockDeviceVault(auth.user.sessionId, folder, authKey)
    : await unlockDeviceFolder(auth.user.sessionId, folder, password);
  if (!ok) {
    await noteFailure(attemptKey);
    return json({ error: "bad_password" }, 403);
  }
  await clearFailures(attemptKey);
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
