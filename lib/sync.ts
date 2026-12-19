import { ancestorLocked, changesSince, getNode, listAll, nodePath, toPublic, type NodeRow } from "./nodes";

export async function listSyncNodes(userId: string, sessionId: string) {
  const nodes = await listAll(userId);
  const visible = [];
  for (const node of nodes) {
    if (!node.parentId && !node.name) continue;
    const lockedFolder = await ancestorLocked(sessionId, node);
    if (lockedFolder && lockedFolder.id !== node.id) continue;
    visible.push({
      ...toPublic(node, Boolean(lockedFolder && lockedFolder.id === node.id)),
      path: await nodePath(node),
      sha: node.contentSha,
    });
  }
  return visible;
}

export async function visibleSyncChanges(userId: string, sessionId: string, since: number) {
  const changes = await changesSince(userId, Number.isFinite(since) ? since : 0);
  const visible = [];
  for (const row of changes) {
    const nodeId = String(row.node_id);
    const hidden = await changeHidden(sessionId, nodeId);
    if (hidden) continue;
    visible.push({ id: Number(row.id), nodeId, action: String(row.action) });
  }
  const cursor = changes.length ? Number(changes[changes.length - 1].id) : since;
  return { cursor, changes: visible };
}

async function changeHidden(sessionId: string, nodeId: string) {
  const node = await getNode(nodeId);
  if (!node) return false;
  const locked = await ancestorLocked(sessionId, node);
  return Boolean(locked && locked.id !== node.id);
}

export async function parentUnlocked(sessionId: string, parent: NodeRow) {
  return !(await ancestorLocked(sessionId, parent));
}
