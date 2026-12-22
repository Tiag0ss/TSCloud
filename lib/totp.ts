import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;
const DIGITS = 6;

export function newTotpSecret() {
  return randomBytes(20);
}

export function base32Encode(bytes: Buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input: string) {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  if (!clean) return null;
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return bytes.length ? Buffer.from(bytes) : null;
}

export function totpCode(secret: Buffer, step: number) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac("sha1", secret).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  return String(binary % 10 ** DIGITS).padStart(DIGITS, "0");
}

export function currentTotpStep(now = Date.now()) {
  return Math.floor(now / 1000 / STEP_SECONDS);
}

export function verifyTotp(secret: Buffer, code: string, lastStep: number | null, now = Date.now()) {
  const digits = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const step = currentTotpStep(now);
  const given = Buffer.from(digits);
  for (const delta of [-1, 0, 1]) {
    const candidate = step + delta;
    if (candidate < 0) continue;
    if (lastStep !== null && candidate <= lastStep) continue;
    const expected = Buffer.from(totpCode(secret, candidate));
    if (expected.length === given.length && timingSafeEqual(expected, given)) return candidate;
  }
  return null;
}

export function otpauthUri(username: string, secret: string) {
  const label = encodeURIComponent(`TSCloud:${username}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=TSCloud&algorithm=SHA1&digits=6&period=30`;
}
