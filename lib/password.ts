import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { MAX_PASSWORD_LENGTH } from "./config";

const CURRENT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LEGACY = { N: 16384, r: 8, p: 1 };

export const SCRYPT_N = CURRENT.N;
export const SCRYPT_R = CURRENT.r;
export const SCRYPT_P = CURRENT.p;
export const SCRYPT_MAXMEM = CURRENT.maxmem;

export function deriveScrypt(password: string, salt: Buffer, params: { N: number; r: number; p: number; maxmem?: number } = CURRENT) {
  return derive(password, salt, params);
}

export function passwordLengthOk(password: string) {
  return password.length > 0 && password.length <= MAX_PASSWORD_LENGTH;
}

function derive(password: string, salt: Buffer, params: { N: number; r: number; p: number; maxmem?: number }) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCb(password, salt, 32, params, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  if (!passwordLengthOk(password)) throw new Error("password length");
  const salt = randomBytes(16);
  const hash = await derive(password, salt, CURRENT);
  return `scrypt$${CURRENT.N}$${CURRENT.r}$${CURRENT.p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

function parseStored(stored: string) {
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 6) return null;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (!Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return null;
    return { N, r, p, saltHex: parts[4], hashHex: parts[5], legacy: false };
  }
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return null;
  return { ...LEGACY, saltHex, hashHex, legacy: true };
}

export function passwordNeedsRehash(stored: string) {
  const parsed = parseStored(stored);
  return !parsed || parsed.legacy || parsed.N < CURRENT.N;
}

export async function verifyPassword(password: string, stored: string) {
  if (!passwordLengthOk(password)) return false;
  const parsed = parseStored(stored);
  if (!parsed) return false;
  const salt = Buffer.from(parsed.saltHex, "hex");
  const expected = Buffer.from(parsed.hashHex, "hex");
  const actual = await derive(password, salt, { N: parsed.N, r: parsed.r, p: parsed.p, maxmem: CURRENT.maxmem });
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
