import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { sha256Hex } from "./crypto";
import { execute, query } from "./db";
import { migrate } from "./schema";
import type { AuthUser } from "./session";

export const OAUTH_SCOPES = ["files.read", "files.write"] as const;
export type OauthScope = (typeof OAUTH_SCOPES)[number];

const ACCESS_TTL_SEC = 60 * 60;
const REFRESH_TTL_SEC = 30 * 24 * 60 * 60;
const CODE_TTL_SEC = 5 * 60;

export type OauthClient = {
  id: string;
  userId: string;
  name: string;
  redirectUris: string[];
  createdAt: string;
};

function newSecret() {
  return randomBytes(32).toString("hex");
}

function parseUris(value: string) {
  return value
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function normalizeScope(value: string | null | undefined) {
  const requested = (value ?? OAUTH_SCOPES.join(" "))
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const unique = [...new Set(requested)];
  if (unique.length === 0) return null;
  if (unique.some((item) => !OAUTH_SCOPES.includes(item as OauthScope))) return null;
  return unique.join(" ");
}

export function hasScope(scope: string, need: OauthScope) {
  return scope.split(/\s+/).includes(need);
}

export function isRedirectUri(value: string) {
  try {
    const url = new URL(value);
    if (url.hash) return false;
    if (url.protocol === "https:") return true;
    if (url.protocol !== "http:") return false;
    const host = url.hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

export function pkceChallenge(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function listOauthClients(userId: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT id, user_id, name, redirect_uris, created_at FROM oauth_clients WHERE user_id = ? ORDER BY created_at DESC",
    [userId],
  );
  return rows.map((row) => ({
    id: row.id as string,
    userId: row.user_id as string,
    name: row.name as string,
    redirectUris: parseUris(row.redirect_uris as string),
    createdAt: new Date(row.created_at).toISOString(),
  })) satisfies OauthClient[];
}

export async function createOauthClient(userId: string, name: string, redirectUris: string[]) {
  await migrate();
  const id = randomUUID();
  const secret = newSecret();
  await execute(
    "INSERT INTO oauth_clients (id, user_id, name, secret_hash, redirect_uris, created_at) VALUES (?, ?, ?, ?, ?, NOW())",
    [id, userId, name, sha256Hex(secret), redirectUris.join("\n")],
  );
  return { id, secret, name, redirectUris };
}

export async function deleteOauthClient(userId: string, id: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT id FROM oauth_clients WHERE id = ? AND user_id = ?", [id, userId]);
  if (!rows[0]) return false;
  await execute("DELETE FROM oauth_tokens WHERE client_id = ?", [id]);
  await execute("DELETE FROM oauth_codes WHERE client_id = ?", [id]);
  await execute("DELETE FROM oauth_clients WHERE id = ? AND user_id = ?", [id, userId]);
  return true;
}

export async function findOauthClient(id: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT id, user_id, name, secret_hash, redirect_uris, created_at FROM oauth_clients WHERE id = ?",
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id as string,
    userId: row.user_id as string,
    name: row.name as string,
    secretHash: row.secret_hash as string,
    redirectUris: parseUris(row.redirect_uris as string),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function clientSecretOk(clientId: string, secret: string) {
  const client = await findOauthClient(clientId);
  if (!client || !secret) return false;
  return safeEqual(client.secretHash, sha256Hex(secret));
}

export async function issueAuthCode(input: {
  clientId: string;
  userId: string;
  redirectUri: string;
  scope: string;
  codeChallenge: string;
}) {
  await migrate();
  const code = newSecret();
  await execute(
    `INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, scope, code_challenge, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [sha256Hex(code), input.clientId, input.userId, input.redirectUri, input.scope, input.codeChallenge, CODE_TTL_SEC],
  );
  return code;
}

async function issueTokens(clientId: string, userId: string, scope: string) {
  const id = randomUUID();
  const access = newSecret();
  const refresh = newSecret();
  await execute(
    `INSERT INTO oauth_tokens (id, client_id, user_id, access_hash, refresh_hash, scope, expires_at, refresh_expires_at)
     VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? SECOND), DATE_ADD(NOW(), INTERVAL ? SECOND))`,
    [id, clientId, userId, sha256Hex(access), sha256Hex(refresh), scope, ACCESS_TTL_SEC, REFRESH_TTL_SEC],
  );
  return {
    access_token: access,
    token_type: "Bearer",
    expires_in: ACCESS_TTL_SEC,
    refresh_token: refresh,
    scope,
  };
}

export async function exchangeAuthCode(input: {
  clientId: string;
  code: string;
  redirectUri: string;
  verifier: string;
}) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT client_id, user_id, redirect_uri, scope, code_challenge
     FROM oauth_codes WHERE code_hash = ? AND expires_at > NOW()`,
    [sha256Hex(input.code)],
  );
  const row = rows[0];
  await execute("DELETE FROM oauth_codes WHERE code_hash = ?", [sha256Hex(input.code)]);
  if (!row) return null;
  if (row.client_id !== input.clientId || row.redirect_uri !== input.redirectUri) return null;
  if (!safeEqual(row.code_challenge as string, pkceChallenge(input.verifier))) return null;
  return issueTokens(input.clientId, row.user_id as string, row.scope as string);
}

export async function refreshAccessToken(clientId: string, refreshToken: string) {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT id, user_id, scope FROM oauth_tokens
     WHERE client_id = ? AND refresh_hash = ? AND refresh_expires_at > NOW()`,
    [clientId, sha256Hex(refreshToken)],
  );
  const row = rows[0];
  if (!row) return null;
  await execute("DELETE FROM oauth_tokens WHERE id = ?", [row.id]);
  return issueTokens(clientId, row.user_id as string, row.scope as string);
}

export async function userFromAccessToken(token: string): Promise<(AuthUser & { scope: string }) | null> {
  if (!token) return null;
  await migrate();
  const rows = await query<RowDataPacket[]>(
    `SELECT t.id, t.scope, u.id AS user_id, u.username, u.role
     FROM oauth_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.access_hash = ? AND t.expires_at > NOW() AND u.disabled = 0`,
    [sha256Hex(token)],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.user_id as string,
    username: row.username as string,
    sessionId: row.id as string,
    role: row.role === "admin" ? "admin" : "user",
    scope: row.scope as string,
  };
}

export async function oauthOriginAllowed(origin: string) {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) return false;
  await migrate();
  const rows = await query<RowDataPacket[]>("SELECT redirect_uris FROM oauth_clients");
  for (const row of rows) {
    for (const uri of parseUris(String(row.redirect_uris ?? ""))) {
      try {
        if (new URL(uri).origin === parsed.origin) return true;
      } catch {
        continue;
      }
    }
  }
  return false;
}

export async function deleteOauthForUser(userId: string) {
  await migrate();
  await execute("DELETE FROM oauth_tokens WHERE user_id = ?", [userId]);
  await execute("DELETE FROM oauth_codes WHERE user_id = ?", [userId]);
  await execute("DELETE FROM oauth_clients WHERE user_id = ?", [userId]);
}
