import { json } from "@/lib/http";
import { ancestorLocked, ensureRoot, isDriveRoot, isUnlocked, listChildren, listTopLevel, toPublic, type NodeRow } from "@/lib/nodes";
import { requireUser } from "@/lib/guard";
import { listGrantedFiles, listGrantedTrees } from "@/lib/grants";

export type FolderTreeNode = {
  id: string;
  parentId: string | null;
  name: string;
  locked: boolean;
  protected: boolean;
  color: string | null;
  icon: string | null;
  shared?: boolean;
  grantRoot?: boolean;
  permission?: "owner" | "read" | "edit";
  ownerName?: string;
  children: FolderTreeNode[];
};

async function folderLocked(sessionId: string, folder: NodeRow) {
  return Boolean(folder.passwordHash) && !(await isUnlocked(sessionId, folder.id));
}

async function buildTree(
  sessionId: string,
  folder: NodeRow,
  locked: boolean,
  extra?: Partial<Pick<FolderTreeNode, "shared" | "grantRoot" | "permission" | "ownerName" | "name">>,
): Promise<FolderTreeNode> {
  const node: FolderTreeNode = {
    id: folder.id,
    parentId: extra?.shared && !folder.parentId ? folder.id : folder.parentId,
    name: extra?.name ?? folder.name,
    locked,
    protected: Boolean(folder.passwordHash),
    color: folder.color,
    icon: folder.icon,
    shared: extra?.shared,
    grantRoot: extra?.grantRoot,
    permission: extra?.permission ?? "owner",
    ownerName: extra?.ownerName,
    children: [],
  };
  if (locked) return node;
  const children = await listChildren(folder.ownerId, folder.id);
  for (const child of children) {
    if (child.kind !== "folder") continue;
    node.children.push(
      await buildTree(sessionId, child, await folderLocked(sessionId, child), extra?.shared
        ? { shared: true, permission: extra.permission, ownerName: extra.ownerName }
        : undefined),
    );
  }
  return node;
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const root = await ensureRoot(auth.user.id);
  const tree = await buildTree(auth.user.sessionId, root, false);
  const extraRoots = [];
  for (const item of await listTopLevel(auth.user.id)) {
    if (isDriveRoot(item) || item.kind !== "folder") continue;
    extraRoots.push(await buildTree(auth.user.sessionId, item, await folderLocked(auth.user.sessionId, item)));
  }
  const granted = await listGrantedTrees(auth.user.id);
  const shared = [];
  for (const item of granted) {
    const locked = await folderLocked(auth.user.sessionId, item.node);
    const name = item.node.name || item.grant.ownerName;
    shared.push(
      await buildTree(auth.user.sessionId, item.node, locked, {
        shared: true,
        grantRoot: true,
        permission: item.grant.permission,
        ownerName: item.grant.ownerName,
        name: item.node.parentId ? name : `${item.grant.ownerName}`,
      }),
    );
  }
  const sharedFiles = [];
  for (const item of await listGrantedFiles(auth.user.id)) {
    const lockedFolder = await ancestorLocked(auth.user.sessionId, item.node);
    if (lockedFolder && lockedFolder.id !== item.node.id) continue;
    sharedFiles.push({
      ...toPublic(item.node, false),
      access: item.grant.permission,
      shared: true,
      ownerName: item.grant.ownerName,
    });
  }
  return json({ rootId: root.id, tree, extraRoots, shared, sharedFiles });
}
