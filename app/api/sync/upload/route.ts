import { badName, json, refuseCrossSite } from "@/lib/http";
import { conflictName, findChild, getNode, mimeFor, toPublic, writeFileNode } from "@/lib/nodes";
import { requireUser } from "@/lib/guard";
import { ensureSyncFolders, parentSyncable } from "@/lib/sync";
import { inVault } from "@/lib/vault";
import { QuotaExceeded } from "@/lib/quota";
import { contentLengthTooLarge, limitedBody, UploadTooLarge } from "@/lib/upload";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const rel = url.searchParams.get("path") ?? "";
  const baseVersion = Number(url.searchParams.get("baseVersion") || "0");
  const parts = rel.split("/").filter(Boolean);
  const name = parts.pop() ?? "";
  if (!name || badName(name) || parts.some((part) => badName(part))) return json({ error: "bad_name" }, 400);
  if (contentLengthTooLarge(request)) return json({ error: "too_large" }, 413);
  let parentId: string;
  try {
    parentId = (await ensureSyncFolders(auth.user.id, parts, auth.user.sessionId)).id;
  } catch (error) {
    if (error instanceof Error && error.message === "locked") return json({ error: "locked" }, 423);
    if (error instanceof Error && error.message === "not_folder") return json({ error: "not_folder" }, 400);
    throw error;
  }
  const parent = await getNode(parentId);
  if (!parent || !(await parentSyncable(parent, auth.user.sessionId))) return json({ error: "locked" }, 423);
  const vault = await inVault(parent);
  const sealed = url.searchParams.get("sealed") === "1";
  if (vault && !sealed) return json({ error: "vault_required" }, 400);
  const plainSize = Number(url.searchParams.get("plainSize") || "");
  const plainSha = url.searchParams.get("plainSha");
  const existing = await findChild(auth.user.id, parentId, name);
  if (existing && existing.kind !== "file") return json({ error: "exists" }, 409);
  try {
    if (existing && baseVersion > 0 && existing.version !== baseVersion) {
      const copy = conflictName(name);
      const node = await writeFileNode({
        ownerId: auth.user.id,
        parentId,
        name: copy,
        mime: mimeFor(copy),
        source: limitedBody(request),
        contentSealed: sealed,
        plainSize: sealed && Number.isFinite(plainSize) ? plainSize : undefined,
        plainSha: sealed ? plainSha : null,
      });
      return json({ conflict: true, node: toPublic(node, false), kept: toPublic(existing, false) });
    }
    const node = await writeFileNode({
      ownerId: auth.user.id,
      parentId,
      name,
      mime: mimeFor(name),
      source: limitedBody(request),
      existing,
      contentSealed: sealed,
      plainSize: sealed && Number.isFinite(plainSize) ? plainSize : undefined,
      plainSha: sealed ? plainSha : null,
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
