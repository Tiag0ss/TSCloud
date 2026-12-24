import { json } from "@/lib/http";
import { fillFolderSizes } from "@/lib/folderSize";
import { ancestorLocked, ensureRoot, isDriveRoot, isUnlocked, listChildren, listTopLevel, toPublic, type NodeRow } from "@/lib/nodes";
import { requireUser } from "@/lib/guard";
import { listGrantedFiles, listGrantedTrees } from "@/lib/grants";

export type FolderTreeNode = {
  id: string;
  parentId: string | null;
  name: string;
  locked: boolean;
  protected: boolean;
  inVault: boolean;
  nameSealed: boolean;
  nameEnc: string | null;
  color: string | null;
  icon: string | null;
  shared?: boolean;
  grantRoot?: boolean;
  permission?: "owner" | "read" | "edit";
  ownerName?: string;
  size: number;
  children: FolderTreeNode[];
};

async function folderLocked(sessionId: string, folder: NodeRow) {
  return Boolean(folder.passwordHash || folder.vaultVerifier) && !(await isUnlocked(sessionId, folder.id));
}

async function buildTree(
  sessionId: string,
  folder: NodeRow,
  locked: boolean,
  extra?: Partial<Pick<FolderTreeNode, "shared" | "grantRoot" | "permission" | "ownerName" | "name">>,
  parentVault = false,
): Promise<FolderTreeNode> {
  const vault = parentVault || Boolean(folder.passwordHash || folder.vaultVerifier);
  const node: FolderTreeNode = {
    id: folder.id,
    parentId: extra?.shared && !folder.parentId ? folder.id : folder.parentId,
    name: extra?.name ?? folder.name,
    locked,
    protected: Boolean(folder.passwordHash || folder.vaultVerifier),
    inVault: vault,
    nameSealed: folder.nameSealed,
    nameEnc: folder.nameEnc,
    color: folder.color,
    icon: folder.icon,
    shared: extra?.shared,
    grantRoot: extra?.grantRoot,
    permission: extra?.permission ?? "owner",
    ownerName: extra?.ownerName,
    size: 0,
    children: [],
  };
  if (locked) return node;
  const children = await listChildren(folder.ownerId, folder.id);
  for (const child of children) {
    if (child.kind !== "folder") continue;
    node.children.push(
      await buildTree(sessionId, child, await folderLocked(sessionId, child), extra?.shared
        ? { shared: true, permission: extra.permission, ownerName: extra.ownerName }
        : undefined, vault),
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
  const folders: FolderTreeNode[] = [];
  function collect(node: FolderTreeNode) {
    folders.push(node);
    for (const child of node.children) collect(child);
  }
  collect(tree);
  for (const node of extraRoots) collect(node);
  for (const node of shared) collect(node);
  const sized = folders.map((node) => ({ id: node.id, kind: "folder" as const, size: node.size, locked: node.locked }));
  await fillFolderSizes(auth.user.sessionId, sized);
  const sizes = new Map(sized.map((node) => [node.id, node.size]));
  function apply(node: FolderTreeNode) {
    node.size = sizes.get(node.id) ?? 0;
    for (const child of node.children) apply(child);
  }
  apply(tree);
  for (const node of extraRoots) apply(node);
  for (const node of shared) apply(node);
  return json({ rootId: root.id, tree, extraRoots, shared, sharedFiles });
}
