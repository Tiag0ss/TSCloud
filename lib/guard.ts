import { json } from "./http";
import { ancestorLocked, getNode, type NodeRow } from "./nodes";
import { currentUser, type AuthUser } from "./session";

export async function requireUser(request: Request) {
  const user = await currentUser(request);
  if (!user) return { error: json({ error: "unauthorized" }, 401) };
  return { user };
}

export async function requireOwnedNode(user: AuthUser, id: string) {
  const node = await getNode(id);
  if (!node || node.ownerId !== user.id) return { error: json({ error: "not_found" }, 404) };
  const locked = await ancestorLocked(user.sessionId, node);
  if (locked && locked.id !== node.id) return { error: json({ error: "locked", folderId: locked.id }, 423) };
  if (locked && locked.id === node.id && node.kind === "folder") {
    return { node, locked: true };
  }
  return { node, locked: false };
}

export function officeExt(name: string) {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

export type { NodeRow };
