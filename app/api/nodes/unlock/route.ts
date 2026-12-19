import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { lockFolderUnlocks, lockUnlocksOutside, touchFolderUnlocks } from "@/lib/nodes";
import { readJsonObject, readString } from "@/lib/validate";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  const parentId = body ? readString(body.parentId) : undefined;
  if (parentId === "home") {
    await lockFolderUnlocks(auth.user.sessionId);
    return json({ ok: true });
  }
  if (parentId) {
    const access = await requireAccessibleNode(auth.user, parentId);
    if ("error" in access) return access.error;
    await lockUnlocksOutside(auth.user.sessionId, access.node);
    return json({ ok: true });
  }
  await touchFolderUnlocks(auth.user.sessionId);
  return json({ ok: true });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  await lockFolderUnlocks(auth.user.sessionId);
  return json({ ok: true });
}
