import { badName, json, refuseCrossSite } from "@/lib/http";
import { getNode } from "@/lib/nodes";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { ensureSyncFolders, parentSyncable } from "@/lib/sync";
import { inVault } from "@/lib/vault";
import { resolveWriteName } from "@/lib/vaultWrite";
import { createChunkSession, sweepChunkSessions, SYNC_CHUNK_BYTES } from "@/lib/syncChunks";

function parseClientMtime(raw: string | null) {
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000) return null;
  return date.getTime();
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  await sweepChunkSessions();
  const url = new URL(request.url);
  const rel = url.searchParams.get("path") ?? "";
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
  const size = Number(url.searchParams.get("size") || "");
  try {
    const session = await createChunkSession({
      ownerId: auth.user.id,
      parentId,
      name: write.name,
      size,
      baseVersion: Number(url.searchParams.get("baseVersion") || "0"),
      mime: write.mime,
      sealed,
      plainSize: Number(url.searchParams.get("plainSize") || "") || undefined,
      plainSha: url.searchParams.get("plainSha"),
      sealedName: write.sealed,
      mtime: parseClientMtime(url.searchParams.get("mtime")),
    });
    return json({ uploadId: session.id, chunkSize: SYNC_CHUNK_BYTES, chunks: session.chunks });
  } catch (error) {
    if (error instanceof Error && error.message === "too_large") return json({ error: "too_large" }, 413);
    throw error;
  }
}
