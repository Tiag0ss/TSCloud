import { json } from "./http";
import { isGrantRoot, resolveAccess, type NodeAccess } from "./grants";
import { ancestorLocked, getNode, type NodeRow } from "./nodes";
import { currentUser, type AuthUser } from "./session";
import { findUserById } from "./users";

export async function requireUser(request: Request) {
  const user = await currentUser(request);
  if (!user) return { error: json({ error: "unauthorized" }, 401) };
  return { user };
}

export async function requireAdmin(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth;
  if (auth.user.role !== "admin") return { error: json({ error: "forbidden" }, 403) };
  const record = await findUserById(auth.user.id);
  if (!record || record.disabled || record.role !== "admin") return { error: json({ error: "forbidden" }, 403) };
  return auth;
}

export async function requireOwnedNode(user: AuthUser, id: string) {
  const node = await getNode(id);
  if (!node || node.ownerId !== user.id) return { error: json({ error: "not_found" }, 404) };
  const locked = await ancestorLocked(user.sessionId, node);
  if (locked && locked.id !== node.id) return { error: json({ error: "locked", folderId: locked.id }, 423) };
  if (locked && locked.id === node.id && node.kind === "folder") {
    return { node, locked: true, access: "owner" as const };
  }
  return { node, locked: false, access: "owner" as const };
}

export async function requireAccessibleNode(user: AuthUser, id: string, need: "read" | "write" = "read") {
  const node = await getNode(id);
  if (!node) return { error: json({ error: "not_found" }, 404) };
  const access = await resolveAccess(user.id, node);
  if (!access) return { error: json({ error: "not_found" }, 404) };
  if (need === "write" && access === "read") return { error: json({ error: "forbidden" }, 403) };
  const locked = await ancestorLocked(user.sessionId, node);
  if (locked && locked.id !== node.id) return { error: json({ error: "locked", folderId: locked.id }, 423) };
  if (locked && locked.id === node.id && node.kind === "folder") {
    return { node, locked: true, access };
  }
  return { node, locked: false, access };
}

export async function grantRootFor(user: AuthUser, node: NodeRow) {
  if (node.ownerId === user.id) return false;
  return isGrantRoot(user.id, node.id);
}

export function officeExt(name: string) {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

export type { NodeRow, NodeAccess };
