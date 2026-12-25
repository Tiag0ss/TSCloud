import { corsJson } from "./cors";
import { json } from "./http";
import { isGrantRoot, resolveAccess, type NodeAccess } from "./grants";
import { readMasterKeyStatus } from "./masterKey";
import { ancestorLocked, getNode, type NodeRow } from "./nodes";
import { hasScope, userFromAccessToken, type OauthScope } from "./oauth";
import { currentUser, type AuthUser } from "./session";
import { allowsPendingTotp, totpSetupRequired } from "./totpPolicy";
import { findUserById } from "./users";

async function masterBlock() {
  const status = await readMasterKeyStatus();
  if (status.setupRequired) return "setup_required" as const;
  if (status.locked) return "locked" as const;
  return null;
}

export async function requireUser(request: Request) {
  const blocked = await masterBlock();
  if (blocked) return { error: json({ error: blocked }, 503) };
  const user = await currentUser(request);
  if (!user) return { error: json({ error: "unauthorized" }, 401) };
  if (!allowsPendingTotp(request) && (await totpSetupRequired(user.id))) {
    return { error: json({ error: "totp_setup_required" }, 403) };
  }
  return { user };
}

export async function requireOauth(request: Request, scope: OauthScope) {
  const blocked = await masterBlock();
  if (blocked) return { error: await corsJson(request, { error: blocked }, 503) };
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const user = await userFromAccessToken(token);
  if (!user) return { error: await corsJson(request, { error: "unauthorized" }, 401) };
  if (!hasScope(user.scope, scope)) return { error: await corsJson(request, { error: "forbidden" }, 403) };
  if (await totpSetupRequired(user.id)) return { error: await corsJson(request, { error: "totp_setup_required" }, 403) };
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
  if (!node || node.ownerId !== user.id || node.trashedAt) return { error: json({ error: "not_found" }, 404) };
  const locked = await ancestorLocked(user.sessionId, node);
  if (locked && locked.id !== node.id) return { error: json({ error: "locked", folderId: locked.id }, 423) };
  if (locked && locked.id === node.id && node.kind === "folder") {
    return { node, locked: true, access: "owner" as const };
  }
  return { node, locked: false, access: "owner" as const };
}

export async function requireAccessibleNode(user: AuthUser, id: string, need: "read" | "write" = "read") {
  const node = await getNode(id);
  if (!node || node.trashedAt) return { error: json({ error: "not_found" }, 404) };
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
