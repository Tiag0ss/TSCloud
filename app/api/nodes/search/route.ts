import { json } from "@/lib/http";
import { fillFolderSizes } from "@/lib/folderSize";
import { ancestorLocked, ensureRoot, listAll, nodePath, toPublic } from "@/lib/nodes";
import { requireUser } from "@/lib/guard";
import { collectGrantedNodes, listGrantedFiles, listGrantedTrees, resolveAccess } from "@/lib/grants";
import { findUserById } from "@/lib/users";
import { inVault } from "@/lib/vault";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const needle = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (!needle) return json({ results: [] });
  await ensureRoot(auth.user.id);
  const localeNeedle = needle.toLocaleLowerCase("pt-PT");
  const nodes = await listAll(auth.user.id);
  const granted = await listGrantedTrees(auth.user.id);
  for (const item of granted) {
    nodes.push(...(await collectGrantedNodes(item.node)));
  }
  for (const item of await listGrantedFiles(auth.user.id)) {
    nodes.push(item.node);
  }
  const seen = new Set<string>();
  const owners = new Map<string, string>();
  const results = [];
  for (const node of nodes) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    if (!node.parentId && node.ownerId === auth.user.id && !node.name) continue;
    const lockedFolder = await ancestorLocked(auth.user.sessionId, node);
    if (lockedFolder && lockedFolder.id !== node.id) continue;
    if (node.nameSealed) {
      if (lockedFolder && lockedFolder.id !== node.id) continue;
    } else if (!node.name.toLocaleLowerCase("pt-PT").includes(localeNeedle)) continue;
    const access = (await resolveAccess(auth.user.id, node)) ?? "read";
    let ownerName = owners.get(node.ownerId);
    if (!ownerName) {
      ownerName = node.ownerId === auth.user.id ? auth.user.username : ((await findUserById(node.ownerId))?.username ?? "");
      owners.set(node.ownerId, ownerName);
    }
    results.push({
      ...toPublic(node, Boolean(lockedFolder && lockedFolder.id === node.id)),
      path: await nodePath(node),
      access,
      shared: access !== "owner",
      ownerName: ownerName || null,
      inVault: await inVault(node),
    });
  }
  results.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "folder" ? -1 : 1;
    return a.name.localeCompare(b.name, "pt");
  });
  const listed = results.slice(0, 100);
  await fillFolderSizes(auth.user.sessionId, listed);
  return json({ results: listed });
}
