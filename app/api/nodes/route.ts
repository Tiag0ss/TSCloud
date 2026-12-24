import { badName, json, refuseCrossSite } from "@/lib/http";
import {
  createFolder,
  ensureRoot,
  findChild,
  isDriveRoot,
  listChildren,
  listTopLevel,
  toPublic,
} from "@/lib/nodes";
import { fillFolderSizes } from "@/lib/folderSize";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { inVault } from "@/lib/vault";
import { findWriteChild, resolveWriteName } from "@/lib/vaultWrite";
import { findUserById } from "@/lib/users";
import { readJsonObject, readString } from "@/lib/validate";

const HOME_ID = "home";

function homeFolder() {
  return {
    id: HOME_ID,
    parentId: null,
    kind: "folder" as const,
    name: "",
    mime: "inode/directory",
    size: 0,
    version: 1,
    updatedAt: new Date().toISOString(),
    locked: false,
    protected: false,
    access: "owner" as const,
    shared: false,
    ownerName: null,
    home: true,
  };
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const root = await ensureRoot(auth.user.id);
  if (url.searchParams.get("home") === "1" || url.searchParams.get("parentId") === HOME_ID) {
    const children = await listTopLevel(auth.user.id);
    const listed = children.map((child) => ({
      ...toPublic(child, Boolean(child.passwordHash || child.vaultVerifier)),
      access: "owner" as const,
      shared: false,
      ownerName: null,
      root: isDriveRoot(child),
      inVault: Boolean(child.passwordHash || child.vaultVerifier),
    }));
    await fillFolderSizes(auth.user.sessionId, listed);
    return json({
      folder: homeFolder(),
      rootId: root.id,
      children: listed,
    });
  }
  const parentId = url.searchParams.get("parentId") || root.id;
  const locked = await requireAccessibleNode(auth.user, parentId);
  if ("error" in locked) return locked.error;
  const owner = locked.node.ownerId === auth.user.id ? null : await findUserById(locked.node.ownerId);
  const shared = locked.access !== "owner";
  const vault = await inVault(locked.node);
  if (locked.locked) {
    return json({
      folder: { ...toPublic(locked.node, true), access: locked.access, shared, ownerName: owner?.username ?? null, inVault: vault },
      rootId: root.id,
      children: [],
    });
  }
  const children = await listChildren(locked.node.ownerId, parentId);
  const listed = children.map((child) => ({
    ...toPublic(child, Boolean(child.passwordHash || child.vaultVerifier)),
    access: locked.access,
    shared,
    ownerName: owner?.username ?? null,
    inVault: vault || Boolean(child.passwordHash || child.vaultVerifier),
  }));
  await fillFolderSizes(auth.user.sessionId, listed);
  return json({
    folder: {
      ...toPublic(locked.node, false),
      access: locked.access,
      shared,
      ownerName: owner?.username ?? null,
      root: isDriveRoot(locked.node),
      inVault: vault,
    },
    rootId: root.id,
    children: listed,
  });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const name = readString(body.name)?.trim() ?? "";
  const root = await ensureRoot(auth.user.id);
  const parentId = readString(body.parentId) || root.id;
  if (parentId === HOME_ID) {
    if (badName(name)) return json({ error: "bad_name" }, 400);
    if (await findChild(auth.user.id, null, name)) return json({ error: "exists" }, 409);
    const folder = await createFolder(auth.user.id, null, name);
    return json({ node: toPublic(folder, false) });
  }
  const access = await requireAccessibleNode(auth.user, parentId, "write");
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "folder") return json({ error: "locked" }, 423);
  const write = await resolveWriteName({
    parent: access.node,
    name,
    sealedName: body.sealedName,
    nameHash: body.nameHash,
  });
  if ("error" in write) return json({ error: write.error }, 400);
  if (await findWriteChild(access.node.ownerId, parentId, write)) return json({ error: "exists" }, 409);
  const folder = await createFolder(access.node.ownerId, parentId, write.name, write.sealed);
  return json({ node: toPublic(folder, false) });
}
