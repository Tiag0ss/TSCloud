import { badName, json, refuseCrossSite } from "@/lib/http";
import {
  findChild,
  getNode,
  isInsideFolder,
  moveNode,
  readFileBytes,
  renameNode,
  setFolderPassword,
  setFolderStyle,
  toPublic,
  unlockFolder,
  isDriveRoot,
} from "@/lib/nodes";
import { isFolderColor, isFolderIcon } from "@/lib/folderStyle";
import { trashNode } from "@/lib/trash";
import { grantRootFor, requireAccessibleNode, requireOwnedNode, requireUser } from "@/lib/guard";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { verifyPassword } from "@/lib/password";
import { consumeSecondFactor, totpEnabled } from "@/lib/twoFactor";
import { findUserById } from "@/lib/users";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { readJsonObject, readString } from "@/lib/validate";

function folderPasswordOk(value: string | null | undefined) {
  if (value === null) return true;
  if (value === undefined) return false;
  return value.length >= 8 && value.length <= MAX_PASSWORD_LENGTH;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return access.error;
  return json({ node: { ...toPublic(access.node, access.locked), access: access.access } });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  let body = raw;
  if (raw.encryptedPayload || typeof raw.unlock === "string" || "password" in raw) {
    try {
      body = readEncryptedAuthBody(raw);
    } catch {
      return json({ error: "encryption_required" }, 400);
    }
  }
  const unlock = readString(body.unlock);
  const name = readString(body.name);
  const moving = "parentId" in body;
  const password = body.password === null ? null : readString(body.password);
  if (typeof unlock === "string") {
    const access = await requireAccessibleNode(auth.user, id);
    if ("error" in access) return access.error;
    if (access.node.kind !== "folder") return json({ error: "not_folder" }, 400);
    const attemptKey = `${clientAddress(request)}:folder:${access.node.id}`;
    if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
    const ok = await unlockFolder(auth.user.sessionId, access.node, unlock);
    if (!ok) {
      await noteFailure(attemptKey);
      return json({ error: "bad_password" }, 403);
    }
    await clearFailures(attemptKey);
    return json({ ok: true });
  }
  if ("password" in body) {
    const owned = await requireOwnedNode(auth.user, id);
    if ("error" in owned) return owned.error;
    if (owned.node.kind !== "folder" || isDriveRoot(owned.node)) return json({ error: "not_folder" }, 400);
    if (password === undefined && body.password !== null) return json({ error: "invalid" }, 400);
    const nextPassword = password ?? null;
    const currentFolderPassword = readString(body.currentPassword) ?? "";
    const accountPassword = readString(body.accountPassword);
    const totpCode = readString(body.totp) ?? readString(body.code) ?? "";
    const attemptKey = `${clientAddress(request)}:folder-pwd:${owned.node.id}`;
    if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);

    if (typeof accountPassword === "string") {
      if (!(await totpEnabled(auth.user.id))) return json({ error: "needs_admin" }, 403);
      if (!folderPasswordOk(nextPassword)) return json({ error: "short_password" }, 400);
      const record = await findUserById(auth.user.id);
      if (!record || !(await verifyPassword(accountPassword, record.passwordHash))) {
        await noteFailure(attemptKey);
        return json({ error: "credentials" }, 401);
      }
      if (!(await consumeSecondFactor(auth.user.id, totpCode))) {
        await noteFailure(attemptKey);
        return json({ error: "totp" }, 401);
      }
      await clearFailures(attemptKey);
      await setFolderPassword(owned.node, nextPassword);
      const fresh = await getNode(owned.node.id);
      if (fresh && nextPassword) await unlockFolder(auth.user.sessionId, fresh, nextPassword);
      return json({ ok: true });
    }

    if (!folderPasswordOk(nextPassword)) return json({ error: "short_password" }, 400);

    if (owned.node.passwordHash) {
      if (!currentFolderPassword) {
        if (owned.locked) return json({ error: "locked" }, 423);
        return json({ error: "current_required" }, 400);
      }
      if (!(await verifyPassword(currentFolderPassword, owned.node.passwordHash))) {
        await noteFailure(attemptKey);
        return json({ error: "bad_password" }, 403);
      }
    } else if (owned.locked) {
      return json({ error: "locked" }, 423);
    }

    await clearFailures(attemptKey);
    await setFolderPassword(owned.node, nextPassword);
    const fresh = await getNode(owned.node.id);
    if (fresh && nextPassword) await unlockFolder(auth.user.sessionId, fresh, nextPassword);
    return json({ ok: true });
  }
  if ("color" in body || "icon" in body) {
    const access = await requireAccessibleNode(auth.user, id, "write");
    if ("error" in access) return access.error;
    if (access.locked) return json({ error: "locked" }, 423);
    if (access.node.kind !== "folder" || isDriveRoot(access.node)) return json({ error: "not_folder" }, 400);
    let nextColor = access.node.color;
    let nextIcon = access.node.icon;
    if ("color" in body) {
      if (body.color === null || body.color === "default") nextColor = null;
      else if (isFolderColor(body.color) && body.color !== "default") nextColor = body.color;
      else return json({ error: "invalid" }, 400);
    }
    if ("icon" in body) {
      if (body.icon === null || body.icon === "folder") nextIcon = null;
      else if (isFolderIcon(body.icon)) nextIcon = body.icon;
      else return json({ error: "invalid" }, 400);
    }
    await setFolderStyle(access.node, nextColor, nextIcon);
    const fresh = await getNode(id);
    return json({ node: fresh ? toPublic(fresh, false) : null });
  }
  const access = await requireAccessibleNode(auth.user, id, "write");
  if ("error" in access) return access.error;
  if (access.locked) return json({ error: "locked" }, 423);
  if (name) {
    if (isDriveRoot(access.node) || badName(name)) return json({ error: "bad_name" }, 400);
    if (access.access !== "owner" && (await grantRootFor(auth.user, access.node))) {
      return json({ error: "forbidden" }, 403);
    }
    const clash = await findChild(access.node.ownerId, access.node.parentId, name.trim());
    if (clash && clash.id !== access.node.id) return json({ error: "exists" }, 409);
    await renameNode(access.node, name.trim());
  }
  if (moving) {
    if (isDriveRoot(access.node)) return json({ error: "root" }, 400);
    if (access.access !== "owner" && (await grantRootFor(auth.user, access.node))) {
      return json({ error: "forbidden" }, 403);
    }
    const toHome = body.parentId === null || body.parentId === "home";
    const destId = toHome ? null : readString(body.parentId);
    if (!toHome && !destId) return json({ error: "invalid" }, 400);
    if (destId === null) {
      if (access.node.kind !== "folder" || access.node.ownerId !== auth.user.id) {
        return json({ error: "forbidden" }, 403);
      }
      if (access.node.parentId !== null) {
        if (await findChild(access.node.ownerId, null, access.node.name)) return json({ error: "exists" }, 409);
        await moveNode(access.node, null);
      }
    } else if (destId) {
      const dest = await requireAccessibleNode(auth.user, destId, "write");
      if ("error" in dest) return dest.error;
      if (dest.node.kind !== "folder") return json({ error: "not_folder" }, 400);
      if (dest.locked) return json({ error: "locked" }, 423);
      if (dest.node.ownerId !== access.node.ownerId) return json({ error: "forbidden" }, 403);
      if (dest.node.id === access.node.id || (access.node.kind === "folder" && (await isInsideFolder(access.node.id, dest.node.id)))) {
        return json({ error: "invalid" }, 400);
      }
      if (dest.node.id !== access.node.parentId) {
        if (await findChild(access.node.ownerId, dest.node.id, access.node.name)) return json({ error: "exists" }, 409);
        await moveNode(access.node, dest.node.id);
      }
    }
  }
  const fresh = await getNode(id);
  return json({ node: fresh ? toPublic(fresh, false) : null });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id, "write");
  if ("error" in access) return access.error;
  if (isDriveRoot(access.node)) return json({ error: "root" }, 400);
  if (access.locked) return json({ error: "locked" }, 423);
  if (access.access !== "owner" && (await grantRootFor(auth.user, access.node))) {
    return json({ error: "forbidden" }, 403);
  }
  await trashNode(access.node);
  return json({ ok: true });
}

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file") return json({ error: "not_file" }, 400);
  const bytes = await readFileBytes(access.node);
  return new Response(bytes, {
    headers: {
      "content-type": access.node.mime,
      "cache-control": "private, no-store",
    },
  });
}
