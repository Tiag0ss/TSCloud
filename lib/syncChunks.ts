import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir, MAX_UPLOAD_BYTES } from "./config";

export const SYNC_CHUNK_BYTES = 32 * 1024 * 1024;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export type ChunkSession = {
  id: string;
  ownerId: string;
  parentId: string;
  name: string;
  size: number;
  baseVersion: number;
  mime: string;
  sealed: boolean;
  plainSize?: number;
  plainSha?: string | null;
  sealedName?: { nameEnc: string; nameHash: string };
  mtime?: number | null;
  chunks: number;
  createdAt: number;
};

function sessionsRoot() {
  return path.join(dataDir(), "..", "upload-sessions");
}

function sessionDir(id: string) {
  return path.join(sessionsRoot(), id);
}

function metaPath(id: string) {
  return path.join(sessionDir(id), "meta.json");
}

function chunkPath(id: string, index: number) {
  return path.join(sessionDir(id), `chunk-${index}`);
}

export function isUploadId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function createChunkSession(input: Omit<ChunkSession, "id" | "chunks" | "createdAt">) {
  if (!Number.isFinite(input.size) || input.size < 1 || input.size > MAX_UPLOAD_BYTES) {
    throw new Error("too_large");
  }
  const id = randomUUID();
  const session: ChunkSession = {
    ...input,
    id,
    chunks: Math.ceil(input.size / SYNC_CHUNK_BYTES),
    createdAt: Date.now(),
  };
  await mkdir(sessionDir(id), { recursive: true, mode: 0o700 });
  await writeFile(metaPath(id), JSON.stringify(session), { mode: 0o600 });
  return session;
}

export async function readChunkSession(id: string, ownerId: string) {
  if (!isUploadId(id)) return null;
  try {
    const session = JSON.parse(await readFile(metaPath(id), "utf8")) as ChunkSession;
    if (session.ownerId !== ownerId) return null;
    if (Date.now() - session.createdAt > SESSION_TTL_MS) {
      await dropChunkSession(id);
      return null;
    }
    return session;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

export async function writeChunk(session: ChunkSession, index: number, body: AsyncIterable<Uint8Array>) {
  if (!Number.isInteger(index) || index < 0 || index >= session.chunks) throw new Error("bad_chunk");
  const expected = index === session.chunks - 1 ? session.size - index * SYNC_CHUNK_BYTES : SYNC_CHUNK_BYTES;
  const dest = chunkPath(session.id, index);
  const parts: Buffer[] = [];
  let size = 0;
  for await (const piece of body) {
    size += piece.byteLength;
    if (size > expected) throw new Error("too_large");
    parts.push(Buffer.from(piece));
  }
  if (size !== expected) throw new Error("bad_chunk");
  await writeFile(dest, Buffer.concat(parts), { mode: 0o600 });
}

export async function missingChunks(session: ChunkSession) {
  const missing: number[] = [];
  for (let index = 0; index < session.chunks; index += 1) {
    try {
      const info = await stat(chunkPath(session.id, index));
      const expected = index === session.chunks - 1 ? session.size - index * SYNC_CHUNK_BYTES : SYNC_CHUNK_BYTES;
      if (info.size !== expected) missing.push(index);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") missing.push(index);
      else throw error;
    }
  }
  return missing;
}

export async function* readAssembledChunks(session: ChunkSession) {
  for (let index = 0; index < session.chunks; index += 1) {
    yield await readFile(chunkPath(session.id, index));
  }
}

export async function dropChunkSession(id: string) {
  if (!isUploadId(id)) return;
  await rm(sessionDir(id), { recursive: true, force: true });
}

export async function sweepChunkSessions() {
  let names: string[] = [];
  try {
    names = await readdir(sessionsRoot());
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  for (const name of names) {
    if (!isUploadId(name)) continue;
    try {
      const session = JSON.parse(await readFile(metaPath(name), "utf8")) as ChunkSession;
      if (Date.now() - session.createdAt > SESSION_TTL_MS) await dropChunkSession(name);
    } catch (error) {
      if (!(error instanceof SyntaxError) && !(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) {
        throw error;
      }
      await dropChunkSession(name);
    }
  }
}
