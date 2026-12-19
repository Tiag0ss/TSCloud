import { MAX_UPLOAD_BYTES, onlyOfficeJwtSecret, onlyOfficeUrl } from "@/lib/config";
import { json } from "@/lib/http";
import { getNode, writeFileNode } from "@/lib/nodes";
import { UploadTooLarge } from "@/lib/upload";
import { jwtVerify } from "jose";

type CallbackPayload = { status?: number; url?: string; key?: string };

function bearer(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? "";
}

async function readCallback(request: Request): Promise<CallbackPayload | null> {
  let secret: string;
  try {
    secret = onlyOfficeJwtSecret();
  } catch {
    return null;
  }
  let bodyToken = "";
  try {
    const body = (await request.json()) as { token?: string };
    bodyToken = body.token?.trim() || "";
  } catch {
    bodyToken = "";
  }
  const token = bearer(request) || bodyToken;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    if (typeof payload.operation === "string" && payload.operation !== "callback") return null;
    const signed = payload.payload && typeof payload.payload === "object" ? payload.payload as CallbackPayload : payload as CallbackPayload;
    if (typeof signed.key !== "string" || !signed.key) return null;
    return signed;
  } catch {
    return null;
  }
}

function savedFileUrl(raw: string) {
  let incoming: URL;
  try {
    incoming = new URL(raw);
  } catch {
    return null;
  }
  if (incoming.protocol !== "http:" && incoming.protocol !== "https:") return null;
  if (!incoming.pathname.startsWith("/cache/")) return null;
  const base = new URL(onlyOfficeUrl());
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
      await reader.cancel().catch(() => undefined);
      throw new UploadTooLarge();
    }
    yield value;
  }
}

export async function POST(request: Request) {
  const signed = await readCallback(request);
  if (!signed) return json({ error: 1 }, 403);
  const nodeId = new URL(request.url).searchParams.get("nodeId") ?? "";
  const key = signed.key ?? "";
  if (!nodeId || !key.startsWith(`${nodeId}-`)) return json({ error: 1 }, 403);
  if (signed.status !== 2 && signed.status !== 6) return json({ error: 0 });
  if (!signed.url) return json({ error: 1 });
  const target = savedFileUrl(signed.url);
  if (!target) return json({ error: 1 });
  const node = await getNode(nodeId);
  if (!node || node.kind !== "file" || !node.parentId) return json({ error: 1 });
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
  } catch {
    return json({ error: 1 });
  }
  return json({ error: 0 });
}
