import { blobPath, decryptFile } from "./crypto";
import { findUserById } from "./users";
import {
  ensureRoot,
  fileKeyOf,
  findChild,
  isDriveRoot,
  listChildren,
  listTopLevel,
  mimeFor,
  toPublic,
  writeFileNode,
  type NodeRow,
} from "./nodes";
import { requireAccessibleNode } from "./guard";
import type { AuthUser } from "./session";
import { badName } from "./http";
import { QuotaExceeded } from "./quota";
import { contentLengthTooLarge, limitedBody, UploadTooLarge } from "./upload";
import { corsError, corsJson, withCors } from "./cors";
import { MAX_UPLOAD_BYTES } from "./config";

export async function publicNode(user: AuthUser, node: NodeRow, locked: boolean, access: "owner" | "read" | "edit") {
  const owner = node.ownerId === user.id ? null : await findUserById(node.ownerId);
  return {
    ...toPublic(node, locked),
    access,
    shared: access !== "owner",
    ownerName: owner?.username ?? user.username,
    root: isDriveRoot(node),
  };
}

export async function listPublicNodes(user: AuthUser, request: Request, parentId: string | null) {
  const root = await ensureRoot(user.id);
  if (parentId === "home") {
    const children = await listTopLevel(user.id);
    return {
      folder: {
        id: "home",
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
        ownerName: user.username,
        home: true,
      },
      rootId: root.id,
      children: await Promise.all(children.map((child) => publicNode(user, child, Boolean(child.passwordHash || child.vaultVerifier), "owner"))),
    };
  }
  const folderId = parentId || root.id;
  const access = await requireAccessibleNode(user, folderId);
  if ("error" in access) return { error: await corsError(request, access.error) };
  if (access.node.kind !== "folder") return { error: await corsJson(request, { error: "not_folder" }, 400) };
  if (access.locked) {
    return {
      folder: await publicNode(user, access.node, true, access.access),
      rootId: root.id,
      children: [],
    };
  }
  const children = await listChildren(access.node.ownerId, folderId);
  return {
    folder: await publicNode(user, access.node, false, access.access),
    rootId: root.id,
    children: await Promise.all(
      children.map((child) => publicNode(user, child, Boolean(child.passwordHash || child.vaultVerifier), access.access)),
    ),
  };
}

export async function downloadPublicFile(user: AuthUser, request: Request, id: string, download: boolean) {
  const access = await requireAccessibleNode(user, id);
  if ("error" in access) return corsError(request, access.error);
  if (access.locked || access.node.kind !== "file") return corsJson(request, { error: "not_file" }, 400);
  if (access.node.contentSealed) return corsJson(request, { error: "vault_required" }, 400);
  const key = await fileKeyOf(access.node);
  const iterator = decryptFile(blobPath(access.node.id), key);
  const stream = new ReadableStream({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await iterator.return?.(undefined);
    },
  });
  return withCors(
    request,
    new Response(stream, {
      headers: {
        "content-type": access.node.mime,
        "content-length": String(access.node.size),
        "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(access.node.name)}`,
        "cache-control": "private, no-store",
      },
    }),
  );
}

export async function uploadPublicFile(user: AuthUser, request: Request, parentId: string, name: string) {
  if (badName(name)) return corsJson(request, { error: "bad_name" }, 400);
  if (contentLengthTooLarge(request)) return corsJson(request, { error: "too_large" }, 413);
  const root = await ensureRoot(user.id);
  let ownerId = user.id;
  let targetParent: string | null = parentId;
  if (parentId === "home") {
    return corsJson(request, { error: "folder_only" }, 400);
  } else if (!parentId || parentId === root.id) {
    targetParent = root.id;
  } else {
    const access = await requireAccessibleNode(user, parentId, "write");
    if ("error" in access) return corsError(request, access.error);
    if (access.locked || access.node.kind !== "folder") return corsJson(request, { error: "locked" }, 423);
    const { inVault } = await import("./vault");
    if (await inVault(access.node)) return corsJson(request, { error: "vault_required" }, 400);
    ownerId = access.node.ownerId;
    targetParent = parentId;
  }
  const existing = await findChild(ownerId, targetParent, name);
  if (existing && existing.kind !== "file") return corsJson(request, { error: "exists" }, 409);
  try {
    const node = await writeFileNode({
      ownerId,
      parentId: targetParent,
      name,
      mime: mimeFor(name),
      source: limitedBody(request),
      existing,
    });
    return corsJson(request, { node: toPublic(node, false) });
  } catch (error) {
    if (error instanceof UploadTooLarge || (error instanceof Error && error.message === "too_large")) {
      return corsJson(request, { error: "too_large" }, 413);
    }
    if (error instanceof QuotaExceeded) return corsJson(request, { error: "quota" }, 413);
    throw error;
  }
}

export async function uploadPublicBlob(user: AuthUser, request: Request, parentId: string, name: string, file: File) {
  if (file.size > MAX_UPLOAD_BYTES) return corsJson(request, { error: "too_large" }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const upload = new Request("http://local/upload", { method: "POST", body: bytes, headers: request.headers });
  return uploadPublicFile(user, upload, parentId, name);
}
