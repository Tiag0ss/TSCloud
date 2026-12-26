import { json, refuseCrossSite } from "@/lib/http";
import { conflictName, getNode, toPublic, writeFileNode } from "@/lib/nodes";
import { requireUser } from "@/lib/guard";
import { findWriteChild } from "@/lib/vaultWrite";
import { QuotaExceeded } from "@/lib/quota";
import { limitedBody, UploadTooLarge } from "@/lib/upload";
import {
  dropChunkSession,
  missingChunks,
  readAssembledChunks,
  readChunkSession,
  SYNC_CHUNK_BYTES,
  writeChunk,
} from "@/lib/syncChunks";

export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const session = await readChunkSession(id, auth.user.id);
  if (!session) return json({ error: "not_found" }, 404);
  const index = Number(new URL(request.url).searchParams.get("index") || "");
  try {
    await writeChunk(session, index, limitedBody(request, SYNC_CHUNK_BYTES));
    return json({ ok: true });
  } catch (error) {
    if (error instanceof UploadTooLarge || (error instanceof Error && (error.message === "too_large" || error.message === "bad_chunk"))) {
      return json({ error: error instanceof Error ? error.message : "bad_chunk" }, 400);
    }
    throw error;
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const session = await readChunkSession(id, auth.user.id);
  if (!session) return json({ error: "not_found" }, 404);
  const missing = await missingChunks(session);
  if (missing.length) return json({ error: "incomplete", missing }, 409);
  const write = session.sealedName
    ? { name: session.name, mime: session.mime, sealed: session.sealedName }
    : { name: session.name, mime: session.mime };
  const existing = await findWriteChild(auth.user.id, session.parentId, write);
  if (existing && existing.kind !== "file") return json({ error: "exists" }, 409);
  const mtime = session.mtime ? new Date(session.mtime) : null;
  try {
    if (existing && session.baseVersion > 0 && existing.version !== session.baseVersion) {
      if (session.sealedName) {
        await dropChunkSession(id);
        return json({ conflict: true, kept: toPublic(existing, false) }, 409);
      }
      const copy = conflictName(session.name);
      const node = await writeFileNode({
        ownerId: auth.user.id,
        parentId: session.parentId,
        name: copy,
        mime: session.mime,
        source: readAssembledChunks(session),
        contentSealed: session.sealed,
        plainSize: session.plainSize,
        plainSha: session.plainSha,
        mtime,
      });
      await dropChunkSession(id);
      return json({ conflict: true, node: toPublic(node, false), kept: toPublic(existing, false) });
    }
    const node = await writeFileNode({
      ownerId: auth.user.id,
      parentId: session.parentId,
      name: session.name,
      mime: session.mime,
      source: readAssembledChunks(session),
      existing,
      contentSealed: session.sealed,
      plainSize: session.plainSize,
      plainSha: session.plainSha,
      sealedName: session.sealedName,
      mtime,
    });
    await dropChunkSession(id);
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
