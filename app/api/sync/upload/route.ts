import { badName, json, refuseCrossSite } from "@/lib/http";
import { conflictName, getNode, toPublic, writeFileNode } from "@/lib/nodes";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { ensureSyncFolders, parentSyncable } from "@/lib/sync";
import { inVault } from "@/lib/vault";
import { findWriteChild, resolveWriteName } from "@/lib/vaultWrite";
import { QuotaExceeded } from "@/lib/quota";
import { contentLengthTooLarge, limitedBody, UploadTooLarge } from "@/lib/upload";

function parseClientMtime(raw: string | null) {
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) return null;
  return date;
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const rel = url.searchParams.get("path") ?? "";
  const baseVersion = Number(url.searchParams.get("baseVersion") || "0");
  const givenParent = url.searchParams.get("parentId")?.trim() ?? "";
  let parentId: string;
  let name = "";
  if (givenParent) {
    const access = await requireAccessibleNode(auth.user, givenParent, "write");
    if ("error" in access) return access.error;
    if (access.locked || access.node.kind !== "folder") return json({ error: "locked" }, 423);
    parentId = access.node.id;
    name = url.searchParams.get("name")?.trim() ?? "";
  } else {
    const parts = rel.split("/").filter(Boolean);
    name = parts.pop() ?? "";
    if (!name || badName(name) || parts.some((part) => badName(part))) return json({ error: "bad_name" }, 400);
    try {
      parentId = (await ensureSyncFolders(auth.user.id, parts, auth.user.sessionId)).id;
    } catch (error) {
      if (error instanceof Error && error.message === "locked") return json({ error: "locked" }, 423);
      if (error instanceof Error && error.message === "not_folder") return json({ error: "not_folder" }, 400);
      throw error;
    }
  }
  if (contentLengthTooLarge(request)) return json({ error: "too_large" }, 413);
  const mtime = parseClientMtime(url.searchParams.get("mtime"));
  const parent = await getNode(parentId);
  if (!parent || !(await parentSyncable(parent, auth.user.sessionId))) return json({ error: "locked" }, 423);
  const write = await resolveWriteName({
    parent,
    name,
    sealedName: url.searchParams.get("sealedName"),
    nameHash: url.searchParams.get("nameHash"),
    mime: url.searchParams.get("mime"),
  });
  if ("error" in write) return json({ error: write.error }, 400);
  const vault = await inVault(parent);
  const sealed = url.searchParams.get("sealed") === "1";
  if (vault && !sealed) return json({ error: "vault_required" }, 400);
  const plainSize = Number(url.searchParams.get("plainSize") || "");
  const plainSha = url.searchParams.get("plainSha");
  const existing = await findWriteChild(auth.user.id, parentId, write);
  if (existing && existing.kind !== "file") return json({ error: "exists" }, 409);
  try {
    if (existing && baseVersion > 0 && existing.version !== baseVersion) {
      if (write.sealed) return json({ conflict: true, kept: toPublic(existing, false) }, 409);
      const copy = conflictName(write.name);
      const node = await writeFileNode({
        ownerId: auth.user.id,
        parentId,
        name: copy,
        mime: write.mime,
        source: limitedBody(request),
        contentSealed: sealed,
        plainSize: sealed && Number.isFinite(plainSize) ? plainSize : undefined,
        plainSha: sealed ? plainSha : null,
        mtime,
      });
      return json({ conflict: true, node: toPublic(node, false), kept: toPublic(existing, false) });
    }
    const node = await writeFileNode({
      ownerId: auth.user.id,
      parentId,
      name: write.name,
      mime: write.mime,
      source: limitedBody(request),
      existing,
      contentSealed: sealed,
      plainSize: sealed && Number.isFinite(plainSize) ? plainSize : undefined,
      plainSha: sealed ? plainSha : null,
      sealedName: write.sealed,
      mtime,
    });
    const fresh = await getNode(node.id);
    return json({ conflict: false, node: fresh ? toPublic(fresh, false) : null });
  } catch (error) {
    if (error instanceof UploadTooLarge || (error instanceof Error && error.message === "too_large")) {
      return json({ error: "too_large" }, 413);
    }
    if (error instanceof QuotaExceeded) return json({ error: "quota" }, 413);
    throw error;
  }
}
