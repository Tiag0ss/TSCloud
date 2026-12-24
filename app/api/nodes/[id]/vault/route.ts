import { requireOwnedNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { folderProtected, getNode, isDriveRoot, unlockVaultFolder } from "@/lib/nodes";
import {
  clearVault,
  enableVault,
  listVaultFiles,
  listVaultNodes,
  sealNodeName,
  sealedNameOk,
  unsealNodeName,
  VAULT_NAME_HASH,
  vaultFilesReady,
  vaultNamesReady,
  vaultReady,
} from "@/lib/vault";
import { deleteFileVersions } from "@/lib/history";
import { readJsonObject, readString } from "@/lib/validate";

const SALT = /^[0-9a-f]{32}$/;
const VERIFIER = /^[0-9a-f]{64}$/;

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const owned = await requireOwnedNode(auth.user, id);
  if ("error" in owned) return owned.error;
  if (owned.node.kind !== "folder" || isDriveRoot(owned.node)) return json({ error: "not_folder" }, 400);
  const url = new URL(request.url);
  if (url.searchParams.get("files") === "1") {
    if (owned.locked) return json({ error: "locked" }, 423);
    return json({ files: await listVaultFiles(owned.node) });
  }
  if (url.searchParams.get("nodes") === "1") {
    if (owned.locked) return json({ error: "locked" }, 423);
    return json({ nodes: await listVaultNodes(owned.node) });
  }
  return json({
    protected: folderProtected(owned.node),
    legacy: Boolean(owned.node.passwordHash && !owned.node.vaultVerifier),
    vault: vaultReady(owned.node),
    salt: owned.node.vaultSalt,
    check: owned.node.vaultCheck,
    locked: owned.locked,
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const owned = await requireOwnedNode(auth.user, id);
  if ("error" in owned) return owned.error;
  if (owned.node.kind !== "folder" || isDriveRoot(owned.node)) return json({ error: "not_folder" }, 400);
  if (owned.locked) return json({ error: "locked" }, 423);
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const action = readString(body.action);
  if (action === "protect" || action === "rekey") {
    const salt = readString(body.salt) ?? "";
    const verifier = readString(body.verifier) ?? "";
    const check = readString(body.check) ?? "";
    const authKey = readString(body.authKey) ?? "";
    if (!SALT.test(salt) || !VERIFIER.test(verifier) || !check || !authKey) return json({ error: "invalid" }, 400);
    if (action === "protect" && vaultReady(owned.node)) return json({ error: "exists" }, 409);
    if (action === "rekey" && !vaultReady(owned.node)) return json({ error: "not_protected" }, 400);
    if (!(await vaultFilesReady(owned.node))) return json({ error: "unsealed" }, 409);
    if (!(await vaultNamesReady(owned.node))) return json({ error: "unsealed" }, 409);
    await enableVault(owned.node, salt, verifier, check);
    const files = await listVaultFiles(owned.node);
    for (const file of files) await deleteFileVersions(file.id);
    const fresh = await getNode(owned.node.id);
    if (fresh) await unlockVaultFolder(auth.user.sessionId, fresh, authKey);
    return json({ ok: true });
  }
  if (action === "unprotect") {
    if (!vaultReady(owned.node) && !owned.node.passwordHash) return json({ error: "not_protected" }, 400);
    const files = await listVaultFiles(owned.node);
    if (files.some((file) => file.sealed)) return json({ error: "sealed" }, 409);
    const nodes = await listVaultNodes(owned.node);
    if (nodes.some((node) => node.nameSealed)) return json({ error: "sealed" }, 409);
    await clearVault(owned.node);
    for (const file of files) await deleteFileVersions(file.id);
    return json({ ok: true });
  }
  if (action === "seal-names" || action === "unseal-names") {
    const items = Array.isArray(body.names) ? body.names : [];
    const allowed = new Map((await listVaultNodes(owned.node)).map((node) => [node.id, node]));
    for (const item of items) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return json({ error: "invalid" }, 400);
      const row = item as Record<string, unknown>;
      const nodeId = readString(row.id) ?? "";
      const current = allowed.get(nodeId);
      if (!current) return json({ error: "invalid" }, 400);
      if (action === "seal-names") {
        const nameEnc = readString(row.sealedName) ?? "";
        const nameHash = readString(row.nameHash) ?? "";
        if (!sealedNameOk(nameEnc) || !VAULT_NAME_HASH.test(nameHash)) return json({ error: "invalid" }, 400);
        await sealNodeName(nodeId, nameEnc, nameHash);
      } else {
        const name = readString(row.name)?.trim() ?? "";
        if (!name) return json({ error: "invalid" }, 400);
        await unsealNodeName(nodeId, name, current.parentId);
      }
    }
    return json({ ok: true });
  }
  return json({ error: "invalid" }, 400);
}
