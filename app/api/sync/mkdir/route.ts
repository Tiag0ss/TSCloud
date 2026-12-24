import { badName, json, refuseCrossSite } from "@/lib/http";
import { createFolder, toPublic } from "@/lib/nodes";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { ensureSyncFolders, parentSyncable } from "@/lib/sync";
import { inVault } from "@/lib/vault";
import { findWriteChild, resolveWriteName } from "@/lib/vaultWrite";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const parentId = url.searchParams.get("parentId")?.trim() ?? "";
  if (parentId) {
    const access = await requireAccessibleNode(auth.user, parentId, "write");
    if ("error" in access) return access.error;
    if (access.locked || access.node.kind !== "folder") return json({ error: "locked" }, 423);
    if (!(await parentSyncable(access.node, auth.user.sessionId))) return json({ error: "locked" }, 423);
    const write = await resolveWriteName({
      parent: access.node,
      name: url.searchParams.get("name")?.trim() ?? "",
      sealedName: url.searchParams.get("sealedName"),
      nameHash: url.searchParams.get("nameHash"),
    });
    if ("error" in write) return json({ error: write.error }, 400);
    const existing = await findWriteChild(auth.user.id, access.node.id, write);
    if (existing?.kind === "folder") return json({ node: toPublic(existing, false) });
    if (existing) return json({ error: "not_folder" }, 400);
    const folder = await createFolder(auth.user.id, access.node.id, write.name, write.sealed);
    return json({ node: toPublic(folder, false) });
  }
  const rel = url.searchParams.get("path") ?? "";
  const parts = rel.split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => badName(part))) return json({ error: "bad_name" }, 400);
  try {
    const folder = await ensureSyncFolders(auth.user.id, parts, auth.user.sessionId);
    if (await inVault(folder)) return json({ error: "vault_required" }, 400);
    return json({ node: toPublic(folder, false) });
  } catch (error) {
    if (error instanceof Error && error.message === "locked") return json({ error: "locked" }, 423);
    if (error instanceof Error && error.message === "not_folder") return json({ error: "not_folder" }, 400);
    throw error;
  }
}
