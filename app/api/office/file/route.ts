import { blobPath, decryptFile } from "@/lib/crypto";
import { json } from "@/lib/http";
import { errorMessage, logger } from "@/lib/logger";
import { MasterKeyUnavailable, refuseIfMasterUnavailable } from "@/lib/masterKey";
import { fileKeyOf, getNode } from "@/lib/nodes";
import { verifyOfficeToken } from "@/lib/office";

export async function GET(request: Request) {
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  const token = new URL(request.url).searchParams.get("token") ?? "";
  try {
    const payload = await verifyOfficeToken(token);
    if (payload.purpose !== "file" || typeof payload.nodeId !== "string") return json({ error: "forbidden" }, 403);
    const node = await getNode(payload.nodeId);
    if (!node || node.kind !== "file" || node.contentSealed) return json({ error: "not_found" }, 404);
    const key = await fileKeyOf(node);
    const iterator = decryptFile(blobPath(node.id), key);
    const stream = new ReadableStream({
      async pull(controller) {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": node.mime,
        "content-length": String(node.size),
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    if (error instanceof MasterKeyUnavailable) return json({ error: error.code }, 503);
    logger.warn("office file token rejected", { error: errorMessage(error) });
    return json({ error: "forbidden" }, 403);
  }
}
