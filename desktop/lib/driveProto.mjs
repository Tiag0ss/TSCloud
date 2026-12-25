export const OP = {
  STAT: 1,
  LIST: 2,
  READ: 3,
  WRITE: 4,
  CREATE: 5,
  TRUNCATE: 6,
  FLUSH: 7,
  MKDIR: 8,
  UNLINK: 9,
  RMDIR: 10,
  RENAME: 11,
  REFRESH: 12,
  UTIMENS: 13,
};

export const ST = {
  OK: 0,
  ENOENT: 1,
  EEXIST: 2,
  ENOTEMPTY: 3,
  EISDIR: 4,
  EACCES: 5,
  EIO: 6,
  EINVAL: 7,
};

export const MAX_FRAME = 2 * 1024 * 1024;

const ERROR_STATUS = {
  ENOENT: ST.ENOENT,
  EEXIST: ST.EEXIST,
  ENOTEMPTY: ST.ENOTEMPTY,
  EISDIR: ST.EISDIR,
  EACCES: ST.EACCES,
  EINVAL: ST.EINVAL,
};

export function statusFromError(error) {
  return ERROR_STATUS[error] || ST.EIO;
}

export function encodeResponse(status, payload = Buffer.alloc(0)) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const frame = Buffer.alloc(5 + body.length);
  frame.writeUInt32BE(1 + body.length, 0);
  frame[4] = status;
  body.copy(frame, 5);
  return frame;
}

export function decodeRequest(frame) {
  if (frame.length < 1) return null;
  const op = frame[0];
  let offset = 1;
  const readPath = () => {
    if (offset + 2 > frame.length) return null;
    const len = frame.readUInt16BE(offset);
    offset += 2;
    if (offset + len > frame.length) return null;
    const value = frame.subarray(offset, offset + len).toString("utf8");
    offset += len;
    return value;
  };
  if (op === OP.REFRESH) return { op: "refresh", path: "" };
  if (op === OP.READ) {
    if (offset + 16 > frame.length) return null;
    const fileOffset = Number(frame.readBigUInt64BE(offset));
    const size = frame.readUInt32BE(offset + 8);
    const pid = frame.readUInt32BE(offset + 12);
    offset += 16;
    const path = readPath();
    if (path == null) return null;
    return { op: "read", path, offset: fileOffset, size, pid };
  }
  if (op === OP.WRITE) {
    if (offset + 8 > frame.length) return null;
    const fileOffset = Number(frame.readBigUInt64BE(offset));
    offset += 8;
    const path = readPath();
    if (path == null) return null;
    return { op: "write", path, offset: fileOffset, data: frame.subarray(offset) };
  }
  if (op === OP.TRUNCATE) {
    if (offset + 8 > frame.length) return null;
    const size = Number(frame.readBigUInt64BE(offset));
    offset += 8;
    const path = readPath();
    if (path == null) return null;
    return { op: "truncate", path, size };
  }
  if (op === OP.RENAME) {
    const path = readPath();
    const to = readPath();
    if (path == null || to == null) return null;
    return { op: "rename", path, to };
  }
  if (op === OP.UTIMENS) {
    if (offset + 8 > frame.length) return null;
    const mtime = Number(frame.readBigUInt64BE(offset));
    offset += 8;
    const path = readPath();
    if (path == null) return null;
    return { op: "utimens", path, mtime };
  }
  const names = {
    [OP.STAT]: "stat",
    [OP.LIST]: "list",
    [OP.CREATE]: "create",
    [OP.FLUSH]: "flush",
    [OP.MKDIR]: "mkdir",
    [OP.UNLINK]: "unlink",
    [OP.RMDIR]: "rmdir",
  };
  const name = names[op];
  if (!name) return null;
  const path = readPath();
  if (path == null) return null;
  return { op: name, path };
}

export function encodeOk(request, result) {
  if (request.op === "stat") {
    const payload = Buffer.alloc(17);
    payload[0] = result.kind === "folder" ? 0 : 1;
    payload.writeBigUInt64BE(BigInt(result.size || 0), 1);
    payload.writeBigUInt64BE(BigInt(Math.trunc(result.mtime || 0)), 9);
    return encodeResponse(ST.OK, payload);
  }
  if (request.op === "list") {
    const names = result.entries || [];
    const parts = [Buffer.alloc(4)];
    parts[0].writeUInt32BE(names.length, 0);
    for (const name of names) {
      const raw = Buffer.from(String(name), "utf8");
      const head = Buffer.alloc(2);
      head.writeUInt16BE(raw.length, 0);
      parts.push(head, raw);
    }
    return encodeResponse(ST.OK, Buffer.concat(parts));
  }
  if (request.op === "read") return encodeResponse(ST.OK, result.data || Buffer.alloc(0));
  if (request.op === "write") {
    const payload = Buffer.alloc(4);
    payload.writeUInt32BE(result.size || 0, 0);
    return encodeResponse(ST.OK, payload);
  }
  return encodeResponse(ST.OK);
}

export function takeFrame(buffer) {
  if (buffer.length < 4) return null;
  const length = buffer.readUInt32BE(0);
  if (length < 1 || length > MAX_FRAME) return { error: true };
  if (buffer.length < 4 + length) return null;
  return { frame: buffer.subarray(4, 4 + length), rest: buffer.subarray(4 + length) };
}
