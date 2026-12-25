import { MAX_UPLOAD_BYTES } from "@/lib/config";
import { json } from "@/lib/http";
import { errorMessage, logger } from "@/lib/logger";
import { refuseIfMasterUnavailable } from "@/lib/masterKey";
import { getNode, writeFileNode } from "@/lib/nodes";
import { officeRuntime } from "@/lib/officeSettings";
import { UploadTooLarge } from "@/lib/upload";
import { readJsonObject, readString } from "@/lib/validate";
import { jwtVerify } from "jose";

type CallbackPayload = { status?: number; url?: string; key?: string };

function bearer(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? "";
}

function asCallback(value: unknown): CallbackPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const key = readString(record.key);
  if (!key) return null;
  return {
    key,
    url: readString(record.url),
    status: typeof record.status === "number" ? record.status : undefined,
  };
}

async function readCallback(request: Request): Promise<CallbackPayload | null> {
  const runtime = await officeRuntime();
  if (!runtime) {
    logger.warn("office jwt secret missing");
    return null;
  }
  const body = await readJsonObject(request);
  const bodyToken = readString(body?.token)?.trim() || "";
  const token = bearer(request) || bodyToken;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(runtime.jwtSecret), { algorithms: ["HS256"] });
    if (typeof payload.operation === "string" && payload.operation !== "callback") return null;
    const signed = asCallback(payload.payload && typeof payload.payload === "object" ? payload.payload : payload);
    return signed;
  } catch (error) {
    logger.warn("office callback token rejected", { error: errorMessage(error) });
    return null;
  }
}

async function savedFileUrl(raw: string) {
  const runtime = await officeRuntime();
  if (!runtime) return null;
  let incoming: URL;
  try {
    incoming = new URL(raw);
  } catch (error) {
    logger.warn("office callback url invalid", { error: errorMessage(error) });
    return null;
  }
  if (incoming.protocol !== "http:" && incoming.protocol !== "https:") return null;
  if (!incoming.pathname.startsWith("/cache/")) return null;
  const base = new URL(runtime.internalUrl);
  return new URL(`${incoming.pathname}${incoming.search}`, base);
}

async function* responseChunks(response: Response) {
  if (!response.body) return;
  const reader = response.body.getReader();
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    size += value.byteLength;
    if (size > MAX_UPLOAD_BYTES) {
      await reader.cancel().catch((error: unknown) => {
        logger.warn("office callback cancel failed", { error: errorMessage(error) });
      });
      throw new UploadTooLarge();
    }
    yield value;
  }
}

export async function POST(request: Request) {
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  const signed = await readCallback(request);
  if (!signed) return json({ error: 1 }, 403);
  const nodeId = new URL(request.url).searchParams.get("nodeId") ?? "";
  const key = signed.key ?? "";
  if (!nodeId || !key.startsWith(`${nodeId}-`)) return json({ error: 1 }, 403);
  if (signed.status !== 2 && signed.status !== 6) return json({ error: 0 });
  if (!signed.url) return json({ error: 1 });
  const target = await savedFileUrl(signed.url);
  if (!target) return json({ error: 1 });
  const node = await getNode(nodeId);
  if (!node || node.kind !== "file" || node.trashedAt || node.contentSealed) return json({ error: 1 });
  const file = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!file.ok || !file.body) return json({ error: 1 });
  const length = Number(file.headers.get("content-length") || "0");
  if (Number.isFinite(length) && length > MAX_UPLOAD_BYTES) return json({ error: 1 });
  try {
    await writeFileNode({
      ownerId: node.ownerId,
      parentId: node.parentId,
      name: node.name,
      mime: node.mime,
      source: responseChunks(file),
      existing: node,
    });
  } catch (error) {
    logger.error("office callback save failed", { error: errorMessage(error), nodeId });
    return json({ error: 1 });
  }
  return json({ error: 0 });
}
