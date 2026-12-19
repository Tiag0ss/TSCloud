import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { CHUNK_SIZE, dataDir, masterKeyPath, MAX_UPLOAD_BYTES } from "./config";

let masterPromise: Promise<Buffer> | null = null;

export async function masterKey() {
  masterPromise ??= loadMasterKey();
  return masterPromise;
}

async function loadMasterKey() {
  const file = masterKeyPath();
  const dir = path.dirname(file);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  try {
    const raw = (await readFile(file, "utf8")).trim();
    const key = Buffer.from(raw, "hex");
    if (key.length !== 32) throw new Error("master key must be 32 bytes");
    await chmod(file, 0o600);
    return key;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw error;
    const key = randomBytes(32);
    await writeFile(file, key.toString("hex"), { mode: 0o600 });
    await chmod(file, 0o600);
    return key;
  }
}

export function newFileKey() {
  return randomBytes(32);
}

export async function wrapKey(fileKey: Buffer) {
  const master = await masterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  const enc = Buffer.concat([cipher.update(fileKey), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64");
}

export async function unwrapKey(wrapped: string) {
  const master = await masterKey();
  const buf = Buffer.from(wrapped, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", master, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

export async function encryptText(plain: string) {
  const master = await masterKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64");
}

export async function decryptText(payload: string) {
  const master = await masterKey();
  const buf = Buffer.from(payload, "base64");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", master, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
}

export async function nameHash(parentId: string | null, name: string) {
  const master = await masterKey();
  return createHmac("sha256", master)
    .update(`${parentId ?? "root"}\0${name.normalize("NFC").toLocaleLowerCase("pt-PT")}`)
    .digest("hex");
}

export function blobPath(id: string) {
  return path.join(dataDir(), id.slice(0, 2), id);
}

export function versionBlobPath(id: string) {
  return path.join(dataDir(), "versions", id.slice(0, 2), id);
}

export async function ensureDataDir() {
  await mkdir(dataDir(), { recursive: true });
}

function sealChunk(key: Buffer, plain: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(enc.length);
  return Buffer.concat([len, iv, cipher.getAuthTag(), enc]);
}

function openChunk(key: Buffer, iv: Buffer, tag: Buffer, enc: Buffer) {
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

export async function encryptToFile(filePath: string, key: Buffer, source: AsyncIterable<Uint8Array> | Iterable<Uint8Array>, maxBytes = MAX_UPLOAD_BYTES) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const { createWriteStream } = await import("node:fs");
  const out = createWriteStream(filePath, { mode: 0o600 });
  const write = (buf: Buffer) =>
    new Promise<void>((resolve, reject) => {
      out.write(buf, (err) => (err ? reject(err) : resolve()));
    });
  await write(Buffer.from("TSC1"));
  let pending = Buffer.alloc(0);
  let size = 0;
  const hash = createHash("sha256");
  try {
    for await (const piece of source as AsyncIterable<Uint8Array>) {
      const buf = Buffer.from(piece);
      hash.update(buf);
      size += buf.length;
      if (size > maxBytes) throw new Error("too_large");
      pending = Buffer.concat([pending, buf]);
      while (pending.length >= CHUNK_SIZE) {
        await write(sealChunk(key, pending.subarray(0, CHUNK_SIZE)));
        pending = pending.subarray(CHUNK_SIZE);
      }
    }
    if (pending.length > 0 || size === 0) {
      await write(sealChunk(key, pending));
    }
    await new Promise<void>((resolve, reject) => out.end((err: Error | null | undefined) => (err ? reject(err) : resolve())));
  } catch (error) {
    out.destroy();
    const { unlink } = await import("node:fs/promises");
    await unlink(filePath).catch(() => undefined);
    throw error;
  }
  return { size, sha256: hash.digest("hex") };
}

export async function* decryptFile(filePath: string, key: Buffer) {
  const { createReadStream } = await import("node:fs");
  const input = createReadStream(filePath);
  let buf = Buffer.alloc(0);
  let header = false;
  for await (const piece of input) {
    buf = Buffer.concat([buf, piece as Buffer]);
    if (!header) {
      if (buf.length < 4) continue;
      if (buf.subarray(0, 4).toString() !== "TSC1") throw new Error("bad blob");
      buf = buf.subarray(4);
      header = true;
    }
    while (buf.length >= 4) {
      const len = buf.readUInt32BE(0);
      const need = 4 + 12 + 16 + len;
      if (buf.length < need) break;
      const iv = buf.subarray(4, 16);
      const tag = buf.subarray(16, 32);
      const enc = buf.subarray(32, 32 + len);
      yield openChunk(key, iv, tag, enc);
      buf = buf.subarray(need);
    }
  }
  if (!header || buf.length !== 0) throw new Error("truncated blob");
}

export async function readDecrypted(filePath: string, key: Buffer) {
  const parts: Buffer[] = [];
  for await (const chunk of decryptFile(filePath, key)) parts.push(chunk);
  return Buffer.concat(parts);
}

export function sha256Hex(data: Buffer | string) {
  return createHash("sha256").update(data).digest("hex");
}
