import { archiveEntries, planArchive, readArchiveIds } from "@/lib/archive";
import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { errorMessage, logger } from "@/lib/logger";
import { readJsonObject } from "@/lib/validate";
import { zipChunks } from "@/lib/zip";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  const ids = readArchiveIds(body?.ids);
  if (!ids) return json({ error: "invalid" }, 400);
  const planned = await planArchive(auth.user, ids);
  if ("error" in planned) return planned.error;
  const iterator = zipChunks(archiveEntries(planned.plan));
  const stream = new ReadableStream({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) {
        logger.error("archive stream failed", { error: errorMessage(error) });
        controller.error(error);
      }
    },
    async cancel() {
      await iterator.return?.(undefined);
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(planned.plan.filename)}`,
      "cache-control": "private, no-store",
    },
  });
}
