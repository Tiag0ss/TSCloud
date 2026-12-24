import { badName } from "./http";
import { findChild, findChildByHash, mimeFor, type NodeRow } from "./nodes";
import { readString } from "./validate";
import { inVault, sealedNameOk, VAULT_NAME_HASH } from "./vault";

export type WriteName = {
  name: string;
  mime: string;
  sealed?: { nameEnc: string; nameHash: string };
};

export async function parentInVault(parent: NodeRow) {
  return inVault(parent);
}

export function readSealedName(sealedName: unknown, nameHash: unknown) {
  const nameEnc = typeof sealedName === "string" ? sealedName.trim() : "";
  const hash = typeof nameHash === "string" ? nameHash.trim() : "";
  if (!sealedNameOk(nameEnc) || !VAULT_NAME_HASH.test(hash)) return null;
  return { nameEnc, nameHash: hash };
}

export async function resolveWriteName(opts: {
  parent: NodeRow;
  name: string;
  sealedName?: unknown;
  nameHash?: unknown;
  mime?: unknown;
}): Promise<{ error: "bad_name" | "vault_required" } | WriteName> {
  const vault = await parentInVault(opts.parent);
  if (vault) {
    const sealed = readSealedName(opts.sealedName, opts.nameHash);
    if (!sealed) return { error: "vault_required" };
    const mime = typeof opts.mime === "string" && opts.mime.trim() && opts.mime.length <= 180
      ? opts.mime.trim()
      : "application/octet-stream";
    return { name: "", mime, sealed };
  }
  const name = opts.name.trim();
  if (badName(name)) return { error: "bad_name" };
  return { name, mime: mimeFor(name) };
}

export async function findWriteChild(ownerId: string, parentId: string | null, write: WriteName) {
  if (write.sealed) return findChildByHash(ownerId, parentId, write.sealed.nameHash);
  return findChild(ownerId, parentId, write.name);
}

export function sealedFromBody(body: Record<string, unknown>) {
  return {
    sealedName: body.sealedName,
    nameHash: body.nameHash,
    mime: body.mime,
    name: readString(body.name)?.trim() ?? "",
  };
}
