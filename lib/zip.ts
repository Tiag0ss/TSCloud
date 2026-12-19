import { crc32, deflateRawSync } from "node:zlib";

export type ZipSource = {
  path: string;
  mtime: string;
  dir?: boolean;
  data?: Buffer;
};

function dosDateTime(iso: string) {
  const value = new Date(iso);
  const year = Math.max(1980, value.getFullYear());
  return {
    time: (value.getHours() << 11) | (value.getMinutes() << 5) | Math.floor(value.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((value.getMonth() + 1) << 5) | value.getDate(),
  };
}

function u16(value: number) {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value);
  return buf;
}

function u32(value: number) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value >>> 0);
  return buf;
}

export async function* zipChunks(entries: AsyncIterable<ZipSource> | Iterable<ZipSource>) {
  const centrals: Buffer[] = [];
  let offset = 0;
  let count = 0;
  for await (const entry of entries) {
    const name = Buffer.from(entry.path, "utf8");
    const { time, date } = dosDateTime(entry.mtime);
    const raw = entry.dir ? Buffer.alloc(0) : (entry.data ?? Buffer.alloc(0));
    const method = entry.dir ? 0 : 8;
    const compressed = entry.dir ? raw : deflateRawSync(raw);
    const crc = entry.dir ? 0 : crc32(raw);
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0x0800),
      u16(method),
      u16(time),
      u16(date),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(name.length),
      u16(0),
      name,
      compressed,
    ]);
    yield local;
    centrals.push(Buffer.concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0x0800),
      u16(method),
      u16(time),
      u16(date),
      u32(crc),
      u32(compressed.length),
      u32(raw.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(entry.dir ? 0x10 : 0),
      u32(offset),
      name,
    ]));
    offset += local.length;
    count += 1;
  }
  const directory = Buffer.concat(centrals);
  yield directory;
  yield Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(count),
    u16(count),
    u32(directory.length),
    u32(offset),
    u16(0),
  ]);
}
