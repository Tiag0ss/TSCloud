import { json } from "@/lib/http";
import { listActivity } from "@/lib/history";
import { ancestorLocked, getNode } from "@/lib/nodes";
import { requireUser } from "@/lib/guard";

async function hidden(sessionId: string, nodeId: string, parentId: string | null) {
  const node = await getNode(nodeId);
  if (node) {
    const locked = await ancestorLocked(sessionId, node);
    return Boolean(locked && locked.id !== node.id);
  }
  if (!parentId) return false;
  const parent = await getNode(parentId);
  if (!parent) return false;
  return Boolean(await ancestorLocked(sessionId, parent));
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const items = await listActivity(auth.user.id);
  const visible = [];
  for (const item of items) {
    if (await hidden(auth.user.sessionId, item.nodeId, item.parentId)) continue;
    visible.push(item);
  }
  return json({ items: visible });
}
