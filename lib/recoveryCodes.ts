import { randomBytes } from "node:crypto";
import { sha256Hex } from "./crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const RECOVERY_CODE_COUNT = 10;

export function newRecoveryCode() {
  const bytes = randomBytes(8);
  let raw = "";
  for (const byte of bytes) raw += ALPHABET[byte % ALPHABET.length];
  return `${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function newRecoveryCodes() {
  const codes = new Set<string>();
  while (codes.size < RECOVERY_CODE_COUNT) codes.add(newRecoveryCode());
  return [...codes];
}

export function normalizeRecoveryCode(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isRecoveryCode(value: string) {
  return normalizeRecoveryCode(value).length === 8;
}

export function recoveryCodeHash(value: string) {
  return sha256Hex(normalizeRecoveryCode(value));
}
