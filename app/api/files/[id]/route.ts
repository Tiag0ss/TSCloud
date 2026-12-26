import { blobPath, decryptFile } from "@/lib/crypto";
import { fileKeyOf } from "@/lib/nodes";
import { vaultIdOf } from "@/lib/vault";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { json } from "@/lib/http";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file") return json({ error: "not_file" }, 400);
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
  const download = new URL(request.url).searchParams.get("download") === "1";
  const vaultId = access.node.contentSealed ? await vaultIdOf(access.node) : null;
  return new Response(stream, {
    headers: {
      "content-type": access.node.contentSealed ? "application/octet-stream" : access.node.mime,
      ...(access.node.contentSealed ? {} : { "content-length": String(access.node.size) }),
      "content-disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(access.node.name || "download")}`,
      "cache-control": "private, no-store",
      "x-frame-options": download ? "DENY" : "SAMEORIGIN",
      "content-security-policy": download ? "frame-ancestors 'none'" : "frame-ancestors 'self'",
      ...(access.node.contentSealed ? { "x-tscloud-sealed": "1", "x-tscloud-vault": vaultId ?? "" } : {}),
    },
  });
}
