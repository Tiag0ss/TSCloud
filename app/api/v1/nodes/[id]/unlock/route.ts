import { corsError, corsJson, corsOptions, withCors } from "@/lib/cors";
import { requireAccessibleNode, requireOauth } from "@/lib/guard";
import { refuseCrossSite } from "@/lib/http";
import { unlockFolder } from "@/lib/nodes";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { readJsonObject, readString } from "@/lib/validate";

export async function OPTIONS(request: Request) {
  return corsOptions(request);
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return withCors(request, blocked);
  const auth = await requireOauth(request, "files.read");
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return corsError(request, access.error);
  if (access.node.kind !== "folder") return corsJson(request, { error: "not_folder" }, 400);
  const raw = await readJsonObject(request);
  if (!raw) return corsJson(request, { error: "invalid" }, 400);
  let body: Record<string, unknown>;
  try {
    body = readEncryptedAuthBody(raw);
  } catch {
    return corsJson(request, { error: "encryption_required" }, 400);
  }
  const password = readString(body.password) ?? "";
  const attemptKey = `${clientAddress(request)}:oauth-folder:${access.node.id}`;
  if (await tooManyAttempts(attemptKey)) return corsJson(request, { error: "too_many" }, 429);
  const ok = await unlockFolder(auth.user.sessionId, access.node, password);
  if (!ok) {
    await noteFailure(attemptKey);
    return corsJson(request, { error: "bad_password" }, 403);
  }
  await clearFailures(attemptKey);
  return corsJson(request, { ok: true });
}
