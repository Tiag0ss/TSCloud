import { corsError, corsJson, corsOptions } from "@/lib/cors";
import { requireAccessibleNode, requireOauth } from "@/lib/guard";
import { unlockFolder } from "@/lib/nodes";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { readJsonObject, readString } from "@/lib/validate";

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireOauth(request, "files.read");
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return corsError(access.error);
  if (access.node.kind !== "folder") return corsJson({ error: "not_folder" }, 400);
  const body = await readJsonObject(request);
  const password = readString(body?.password) ?? "";
  const attemptKey = `${clientAddress(request)}:oauth-folder:${access.node.id}`;
  if (tooManyAttempts(attemptKey)) return corsJson({ error: "too_many" }, 429);
  const ok = await unlockFolder(auth.user.sessionId, access.node, password);
  if (!ok) {
    noteFailure(attemptKey);
    return corsJson({ error: "bad_password" }, 403);
  }
  clearFailures(attemptKey);
  return corsJson({ ok: true });
}
