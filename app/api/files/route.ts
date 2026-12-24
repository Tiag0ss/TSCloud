import { blankOffice } from "@/lib/blank";
import { json, refuseCrossSite } from "@/lib/http";
import { ensureRoot, mimeFor, toPublic, writeFileNode } from "@/lib/nodes";
import { inVault } from "@/lib/vault";
import { findWriteChild, resolveWriteName } from "@/lib/vaultWrite";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { QuotaExceeded } from "@/lib/quota";
import { contentLengthTooLarge, limitedBody, UploadTooLarge } from "@/lib/upload";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const name = url.searchParams.get("name")?.trim() ?? "";
  const root = await ensureRoot(auth.user.id);
  const parentId = url.searchParams.get("parentId") || root.id;
  if (parentId === "home") return json({ error: "folder_only" }, 400);
  const access = await requireAccessibleNode(auth.user, parentId, "write");
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "folder") return json({ error: "locked" }, 423);
  const write = await resolveWriteName({
    parent: access.node,
    name,
    sealedName: url.searchParams.get("sealedName"),
    nameHash: url.searchParams.get("nameHash"),
    mime: url.searchParams.get("mime"),
  });
  if ("error" in write) return json({ error: write.error }, 400);
  const vault = await inVault(access.node);
  const sealed = url.searchParams.get("sealed") === "1";
  const rewrite = url.searchParams.get("rewrite") === "1";
  if (vault && !sealed && !rewrite) return json({ error: "vault_required" }, 400);
  if (vault && (url.searchParams.get("blank") === "1" || url.searchParams.get("create") === "1") && !sealed) {
    return json({ error: "vault_office" }, 400);
  }
  const plainSize = Number(url.searchParams.get("plainSize") || "");
  const plainSha = url.searchParams.get("plainSha");
  const existing = await findWriteChild(access.node.ownerId, parentId, write);
  if (existing && existing.kind !== "file") return json({ error: "exists" }, 409);
  if (existing && (url.searchParams.get("blank") === "1" || url.searchParams.get("create") === "1")) {
    return json({ error: "exists" }, 409);
  }
  if (contentLengthTooLarge(request)) return json({ error: "too_large" }, 413);
  const displayName = write.name || name;
  const blank = url.searchParams.get("blank") === "1" ? blankOffice(displayName) : null;
  try {
    const node = await writeFileNode({
      ownerId: access.node.ownerId,
      parentId,
      name: write.name,
      mime: write.sealed ? write.mime : mimeFor(write.name),
      source: blank ? (async function* () { yield blank; })() : limitedBody(request),
      existing,
      contentSealed: sealed && !rewrite,
      plainSize: sealed && Number.isFinite(plainSize) ? plainSize : undefined,
      plainSha: sealed ? plainSha : null,
      sealedName: write.sealed,
    });
    return json({ node: toPublic(node, false) });
  } catch (error) {
    if (error instanceof UploadTooLarge || (error instanceof Error && error.message === "too_large")) {
      return json({ error: "too_large" }, 413);
    }
    if (error instanceof QuotaExceeded) return json({ error: "quota" }, 413);
    throw error;
  }
}
