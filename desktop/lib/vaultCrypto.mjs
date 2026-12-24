import { createDecipheriv, createHash, createHmac, pbkdf2 as pbkdf2Cb, randomBytes, createCipheriv } from "node:crypto";
import { promisify } from "node:util";

const pbkdf2 = promisify(pbkdf2Cb);
const ITERATIONS = 600_000;

export async function deriveVaultKeys(password, saltHex) {
  const bits = await pbkdf2(password, Buffer.from(saltHex, "hex"), ITERATIONS, 64, "sha256");
  return { encKey: bits.subarray(0, 32), authKey: bits.subarray(32).toString("hex") };
}

export function sealVaultBytes(encKey, plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encKey, iv);
  const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([Buffer.from("TSCV"), iv, enc, cipher.getAuthTag()]);
}

export function openVaultBytes(encKey, sealed) {
  const buf = Buffer.from(sealed);
  if (buf.length < 32 || buf.subarray(0, 4).toString() !== "TSCV") throw new Error("bad_vault");
  const iv = buf.subarray(4, 16);
  const tag = buf.subarray(buf.length - 16);
  const enc = buf.subarray(16, buf.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", encKey, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

export async function vaultCheckMatches(encKey, check) {
  try {
    return openVaultBytes(encKey, Buffer.from(check, "base64")).toString("utf8") === "tscloud-vault";
  } catch {
    return false;
  }
}

export function sha256Hex(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

export function vaultNameHash(encKey, parentId, name) {
  return createHmac("sha256", encKey)
    .update(`${parentId ?? "root"}\0${String(name).normalize("NFC").toLocaleLowerCase("pt-PT")}`)
    .digest("hex");
}

export function sealVaultName(encKey, name) {
  return sealVaultBytes(encKey, Buffer.from(String(name), "utf8")).toString("base64");
}

export function openVaultName(encKey, sealed) {
  return openVaultBytes(encKey, Buffer.from(sealed, "base64")).toString("utf8");
}
