import { blobPath, decryptFile, unwrapKey, versionBlobPath } from "@/lib/crypto";
import { getFileVersion } from "@/lib/history";
import { fileKeyOf, restoreOwnedVersion, toPublic } from "@/lib/nodes";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { QuotaExceeded } from "@/lib/quota";

function fileStream(iterator: AsyncGenerator<Buffer>) {
  return new ReadableStream({
    async pull(controller) {
      const next = await iterator.next();
      if (next.done) controller.close();
      else controller.enqueue(next.value);
    },
    async cancel() {
      await iterator.return?.(undefined);
    },
  });
}

export async function GET(request: Request, context: { params: Promise<{ id: string; versionId: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id, versionId } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file") return json({ error: "not_file" }, 400);
  const download = new URL(request.url).searchParams.get("download") === "1";
  if (versionId === "current") {
    const key = await fileKeyOf(access.node);
    return new Response(fileStream(decryptFile(blobPath(access.node.id), key)), {
      headers: {
        "content-type": access.node.mime,
        "content-length": String(access.node.size),
        "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(access.node.name)}`,
        "cache-control": "private, no-store",
        "x-frame-options": download ? "DENY" : "SAMEORIGIN",
        "content-security-policy": download ? "frame-ancestors 'none'" : "frame-ancestors 'self'",
        ...(access.node.contentSealed ? { "x-tscloud-sealed": "1" } : {}),
      },
    });
  }
  const version = await getFileVersion(access.node.ownerId, access.node.id, versionId);
  if (!version) return json({ error: "not_found" }, 404);
  if (!version.available) return json({ error: "expired" }, 410);
  const key = await unwrapKey(version.wrappedKey);
  const stamp = `v${version.version}-${access.node.name}`;
  return new Response(fileStream(decryptFile(versionBlobPath(version.id), key)), {
    headers: {
      "content-type": version.mime,
      "content-length": String(version.size),
      "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(stamp)}`,
      "cache-control": "private, no-store",
      "x-frame-options": download ? "DENY" : "SAMEORIGIN",
      "content-security-policy": download ? "frame-ancestors 'none'" : "frame-ancestors 'self'",
    },
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string; versionId: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id, versionId } = await context.params;
  const access = await requireAccessibleNode(auth.user, id, "write");
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file") return json({ error: "not_file" }, 400);
  const version = await getFileVersion(access.node.ownerId, access.node.id, versionId);
  if (!version) return json({ error: "not_found" }, 404);
  if (!version.available) return json({ error: "expired" }, 410);
  try {
    const node = await restoreOwnedVersion(access.node, versionId);
    if (!node) return json({ error: "not_found" }, 404);
    return json({ node: toPublic(node, false) });
  } catch (error) {
    if (error instanceof QuotaExceeded) return json({ error: "quota" }, 413);
    throw error;
  }
}
