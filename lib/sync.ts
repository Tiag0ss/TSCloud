import {
  changesSince,
  createFolder,
  ensureRoot,
  findChild,
  getNode,
  isUnlocked,
  listAll,
  nodePath,
  toPublic,
  type NodeRow,
} from "./nodes";

export async function inLockedTree(node: NodeRow, sessionId: string) {
  let current: NodeRow | null = node;
  while (current) {
    if (current.kind === "folder" && (current.passwordHash || current.vaultVerifier) && !(await isUnlocked(sessionId, current.id))) return true;
    if (!current.parentId) break;
    current = await getNode(current.parentId);
  }
  return false;
}

export async function listSyncNodes(userId: string, sessionId: string) {
  const nodes = await listAll(userId);
  const visible = [];
  for (const node of nodes) {
    if (!node.parentId && !node.name) continue;
    if (await inLockedTree(node, sessionId)) continue;
    visible.push({
      ...toPublic(node, false),
      path: await nodePath(node),
      sha: node.contentSha,
    });
  }
  return visible;
}

export async function listSkippedFolders(userId: string, sessionId: string) {
  const nodes = await listAll(userId);
  const skipped = [];
  for (const node of nodes) {
    if (node.kind !== "folder" || !(node.passwordHash || node.vaultVerifier)) continue;
    if (!(await inLockedTree(node, sessionId))) continue;
    skipped.push({ id: node.id, path: await nodePath(node) });
  }
  return skipped;
}

export async function listProtectedFolders(userId: string, sessionId: string) {
  const nodes = await listAll(userId);
  const folders = [];
  for (const node of nodes) {
    if (node.kind !== "folder" || !(node.passwordHash || node.vaultVerifier)) continue;
    folders.push({
      id: node.id,
      path: await nodePath(node),
      unlocked: await isUnlocked(sessionId, node.id),
      vault: Boolean(node.vaultVerifier),
      salt: node.vaultSalt,
      check: node.vaultCheck,
    });
  }
  folders.sort((a, b) => a.path.localeCompare(b.path, "pt"));
  return folders;
}

export async function visibleSyncChanges(userId: string, since: number, sessionId: string) {
  const changes = await changesSince(userId, Number.isFinite(since) ? since : 0);
  const visible = [];
  for (const row of changes) {
    const nodeId = String(row.node_id);
    const node = await getNode(nodeId);
    if (node && (await inLockedTree(node, sessionId))) continue;
    visible.push({ id: Number(row.id), nodeId, action: String(row.action) });
  }
  const cursor = changes.length ? Number(changes[changes.length - 1].id) : since;
  return { cursor, changes: visible };
}

export async function parentSyncable(parent: NodeRow, sessionId: string) {
  return !(await inLockedTree(parent, sessionId));
}

export async function resolveSyncFolder(ownerId: string, parts: string[], sessionId: string) {
  const root = await ensureRoot(ownerId);
  let parent = root;
  let index = 0;
  if (parts.length) {
    const underRoot = await findChild(ownerId, root.id, parts[0]);
    if (!underRoot) {
      const top = await findChild(ownerId, null, parts[0]);
      if (top?.kind === "folder" && top.name) {
        parent = top;
        index = 1;
      }
    }
  }
  if (!(await parentSyncable(parent, sessionId))) throw new Error("locked");
  for (; index < parts.length; index += 1) {
    const existing = await findChild(ownerId, parent.id, parts[index]);
    if (!existing) return { parent, missing: parts.slice(index) };
    if (existing.kind !== "folder") throw new Error("not_folder");
    if (!(await parentSyncable(existing, sessionId))) throw new Error("locked");
    parent = existing;
  }
  return { parent, missing: [] as string[] };
}

export async function ensureSyncFolders(ownerId: string, parts: string[], sessionId: string) {
  const resolved = await resolveSyncFolder(ownerId, parts, sessionId);
  let parent = resolved.parent;
  for (const part of resolved.missing) {
    if (!(await parentSyncable(parent, sessionId))) throw new Error("locked");
    const existing = await findChild(ownerId, parent.id, part);
    if (existing?.kind === "folder") {
      if (!(await parentSyncable(existing, sessionId))) throw new Error("locked");
      parent = existing;
      continue;
    }
    if (existing) throw new Error("not_folder");
    parent = await createFolder(ownerId, parent.id, part);
  }
  return parent;
}
