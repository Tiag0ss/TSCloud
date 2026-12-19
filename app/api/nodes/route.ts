import { badName, json, refuseCrossSite } from "@/lib/http";
import {
  createFolder,
  ensureRoot,
  findChild,
  listChildren,
  toPublic,
} from "@/lib/nodes";
import { requireOwnedNode, requireUser } from "@/lib/guard";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const root = await ensureRoot(auth.user.id);
  const parentId = url.searchParams.get("parentId") || root.id;
  const access = await requireOwnedNode(auth.user, parentId);
  if ("error" in access) return access.error;
  if (access.locked) return json({ folder: toPublic(access.node, true), children: [] });
  const children = await listChildren(auth.user.id, parentId);
  return json({
    folder: toPublic(access.node, false),
    rootId: root.id,
    children: children.map((child) => toPublic(child, Boolean(child.passwordHash))),
  });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = (await request.json()) as { parentId?: string; name?: string };
  const name = body.name?.trim() ?? "";
  if (badName(name)) return json({ error: "bad_name" }, 400);
  const root = await ensureRoot(auth.user.id);
  const parentId = body.parentId || root.id;
  const access = await requireOwnedNode(auth.user, parentId);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "folder") return json({ error: "locked" }, 423);
  if (await findChild(auth.user.id, parentId, name)) return json({ error: "exists" }, 409);
  const folder = await createFolder(auth.user.id, parentId, name);
  return json({ node: toPublic(folder, false) });
}
