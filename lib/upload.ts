import { MAX_UPLOAD_BYTES } from "./config";

export class UploadTooLarge extends Error {
  constructor() {
    super("too_large");
  }
}

export function contentLengthTooLarge(request: Request, maxBytes = MAX_UPLOAD_BYTES) {
  const raw = request.headers.get("content-length");
  if (!raw) return false;
  const length = Number(raw);
  return Number.isFinite(length) && length > maxBytes;
}

export async function* limitedBody(request: Request, maxBytes = MAX_UPLOAD_BYTES) {
  if (!request.body) return;
  const reader = request.body.getReader();
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new UploadTooLarge();
    }
    yield value;
  }
}

export async function readLimitedText(request: Request, maxBytes = MAX_UPLOAD_BYTES) {
  const chunks: Uint8Array[] = [];
  for await (const chunk of limitedBody(request, maxBytes)) chunks.push(chunk);
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}
