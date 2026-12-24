"use client";

const MAGIC = new TextEncoder().encode("TSCV");
const ITERATIONS = 600_000;
const STORE_PREFIX = "tscloud-vault:";

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function hexToBytes(hex: string) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function bytesToHex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function newVaultSalt() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
}

export async function deriveVaultKeys(password: string, saltHex: string) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: hexToBytes(saltHex), iterations: ITERATIONS },
    base,
    512,
  );
  const all = new Uint8Array(bits);
  return { encKey: all.slice(0, 32), authKey: bytesToHex(all.slice(32)) };
}

async function importEncKey(raw: Uint8Array) {
  return crypto.subtle.importKey("raw", raw as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealVaultBytes(encKey: Uint8Array, plain: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await importEncKey(encKey), plain as BufferSource));
  const out = new Uint8Array(MAGIC.length + iv.length + sealed.length);
  out.set(MAGIC, 0);
  out.set(iv, MAGIC.length);
  out.set(sealed, MAGIC.length + iv.length);
  return out;
}

export async function openVaultBytes(encKey: Uint8Array, sealed: Uint8Array) {
  if (sealed.length < 4 + 12 + 16 || String.fromCharCode(...sealed.slice(0, 4)) !== "TSCV") {
    throw new Error("bad_vault");
  }
  const iv = sealed.slice(4, 16);
  const data = sealed.slice(16);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await importEncKey(encKey), data as BufferSource));
}

export async function makeVaultCheck(encKey: Uint8Array) {
  return bytesToBase64(await sealVaultBytes(encKey, new TextEncoder().encode("tscloud-vault")));
}

export async function vaultNameHash(encKey: Uint8Array, parentId: string | null, name: string) {
  const key = await crypto.subtle.importKey("raw", encKey as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const data = new TextEncoder().encode(`${parentId ?? "root"}\0${name.normalize("NFC").toLocaleLowerCase("pt-PT")}`);
  return bytesToHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, data)));
}

export async function sealVaultName(encKey: Uint8Array, name: string) {
  return bytesToBase64(await sealVaultBytes(encKey, new TextEncoder().encode(name)));
}

export async function openVaultName(encKey: Uint8Array, sealed: string) {
  const opened = await openVaultBytes(encKey, base64ToBytes(sealed));
  return new TextDecoder().decode(opened);
}

export async function revealVaultName<T extends { name: string; nameSealed?: boolean; nameEnc?: string | null }>(
  node: T,
  vaultId: string | null,
) {
  if (!node.nameSealed || !node.nameEnc) return node;
  if (!vaultId) return { ...node, name: "" };
  const key = readVaultKey(vaultId);
  if (!key) return { ...node, name: "" };
  try {
    return { ...node, name: await openVaultName(key, node.nameEnc) };
  } catch {
    return { ...node, name: "" };
  }
}

export async function revealVaultNames<T extends { name: string; nameSealed?: boolean; nameEnc?: string | null }>(
  nodes: T[],
  vaultId: string | null,
) {
  return Promise.all(nodes.map((node) => revealVaultName(node, vaultId)));
}

export function storedVaultIds() {
  const ids: string[] = [];
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const key = sessionStorage.key(i);
    if (key?.startsWith(STORE_PREFIX)) ids.push(key.slice(STORE_PREFIX.length));
  }
  return ids;
}

export async function revealStoredVaultName<T extends { name: string; nameSealed?: boolean; nameEnc?: string | null }>(node: T) {
  if (!node.nameSealed || !node.nameEnc) return node;
  for (const vaultId of storedVaultIds()) {
    const revealed = await revealVaultName(node, vaultId);
    if (revealed.name) return revealed;
  }
  return { ...node, name: "" };
}

export async function revealStoredVaultNames<T extends { name: string; nameSealed?: boolean; nameEnc?: string | null }>(nodes: T[]) {
  return Promise.all(nodes.map((node) => revealStoredVaultName(node)));
}

export async function revealTreeNames<T extends {
  id: string;
  name: string;
  nameSealed?: boolean;
  nameEnc?: string | null;
  protected?: boolean;
  children: T[];
}>(node: T, vaultId: string | null): Promise<T> {
  const currentVault = node.protected ? node.id : vaultId;
  const revealed = await revealVaultName(node, currentVault);
  const children = await Promise.all(node.children.map((child) => revealTreeNames(child, currentVault)));
  children.sort((left, right) => left.name.localeCompare(right.name, "pt"));
  return { ...revealed, children };
}

export async function vaultCheckMatches(encKey: Uint8Array, check: string) {
  try {
    const opened = await openVaultBytes(encKey, base64ToBytes(check));
    return new TextDecoder().decode(opened) === "tscloud-vault";
  } catch {
    return false;
  }
}

export function rememberVaultKey(folderId: string, encKey: Uint8Array) {
  sessionStorage.setItem(`${STORE_PREFIX}${folderId}`, bytesToBase64(encKey));
}

export function readVaultKey(folderId: string) {
  const stored = sessionStorage.getItem(`${STORE_PREFIX}${folderId}`);
  return stored ? base64ToBytes(stored) : null;
}

export function forgetVaultKey(folderId: string) {
  sessionStorage.removeItem(`${STORE_PREFIX}${folderId}`);
}

export function forgetAllVaultKeys() {
  const keys = [];
  for (let i = 0; i < sessionStorage.length; i += 1) {
    const key = sessionStorage.key(i);
    if (key?.startsWith(STORE_PREFIX)) keys.push(key);
  }
  for (const key of keys) sessionStorage.removeItem(key);
}

export function vaultIdFromCrumbs(crumbs: { id: string; protected?: boolean }[]) {
  for (let i = crumbs.length - 1; i >= 0; i -= 1) {
    if (crumbs[i]?.protected) return crumbs[i].id;
  }
  return null;
}

export async function fetchVaultFile(id: string, vaultId: string | null) {
  const res = await fetch(`/api/files/${id}`);
  if (!res.ok) throw new Error("download");
  const sealed = res.headers.get("x-tscloud-sealed") === "1";
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!sealed) return bytes;
  const folderId = res.headers.get("x-tscloud-vault") || vaultId;
  const key = folderId ? readVaultKey(folderId) : null;
  if (!key) throw new Error("locked");
  return openVaultBytes(key, bytes);
}
