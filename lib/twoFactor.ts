import { randomBytes, randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { decryptText, encryptText, sha256Hex } from "./crypto";
import { execute, query } from "./db";
import { qrSvg } from "./qr";
import { isRecoveryCode, newRecoveryCodes, recoveryCodeHash } from "./recoveryCodes";
import { migrate } from "./schema";
import { base32Decode, base32Encode, newTotpSecret, otpauthUri, verifyTotp } from "./totp";

export type ChallengeKind = "web" | "sync";

type TotpRow = {
  username: string;
  totpEnabled: boolean;
  secretEnc: string | null;
  pendingEnc: string | null;
  lastStep: number | null;
};

async function totpRow(userId: string): Promise<TotpRow | null> {
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT username, totp_enabled, totp_secret_enc, totp_pending_enc, totp_last_step FROM users WHERE id = ?",
    [userId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    username: row.username as string,
    totpEnabled: Boolean(row.totp_enabled),
    secretEnc: typeof row.totp_secret_enc === "string" ? row.totp_secret_enc : null,
    pendingEnc: typeof row.totp_pending_enc === "string" ? row.totp_pending_enc : null,
    lastStep: row.totp_last_step === null || row.totp_last_step === undefined ? null : Number(row.totp_last_step),
  };
}

async function secretFrom(enc: string | null) {
  if (!enc) return null;
  const decoded = base32Decode(await decryptText(enc));
  return decoded;
}

export async function totpEnabled(userId: string) {
  const row = await totpRow(userId);
  return Boolean(row?.totpEnabled);
}

export async function beginTotpSetup(userId: string) {
  const row = await totpRow(userId);
  if (!row || row.totpEnabled) return null;
  const secret = base32Encode(newTotpSecret());
  await execute("UPDATE users SET totp_pending_enc = ? WHERE id = ?", [await encryptText(secret), userId]);
  const uri = otpauthUri(row.username, secret);
  return { secret, uri, qrSvg: qrSvg(uri) };
}

export async function confirmTotpSetup(userId: string, code: string) {
  const row = await totpRow(userId);
  if (!row || row.totpEnabled || !row.pendingEnc) return null;
  const secret = await secretFrom(row.pendingEnc);
  if (!secret) return null;
  const step = verifyTotp(secret, code, null);
  if (step === null) return false;
  const codes = newRecoveryCodes();
  await execute(
    "UPDATE users SET totp_secret_enc = ?, totp_pending_enc = NULL, totp_enabled = 1, totp_last_step = ? WHERE id = ?",
    [row.pendingEnc, step, userId],
  );
  await execute("DELETE FROM totp_recovery WHERE user_id = ?", [userId]);
  for (const item of codes) {
    await execute("INSERT INTO totp_recovery (id, user_id, code_hash) VALUES (?, ?, ?)", [randomUUID(), userId, recoveryCodeHash(item)]);
  }
  return codes;
}

export async function replaceRecoveryCodes(userId: string) {
  const row = await totpRow(userId);
  if (!row?.totpEnabled) return null;
  const codes = newRecoveryCodes();
  await execute("DELETE FROM totp_recovery WHERE user_id = ?", [userId]);
  for (const item of codes) {
    await execute("INSERT INTO totp_recovery (id, user_id, code_hash) VALUES (?, ?, ?)", [randomUUID(), userId, recoveryCodeHash(item)]);
  }
  return codes;
}

export async function consumeSecondFactor(userId: string, code: string) {
  const row = await totpRow(userId);
  if (!row?.totpEnabled || !row.secretEnc) return false;
  const secret = await secretFrom(row.secretEnc);
  if (!secret) return false;
  const step = verifyTotp(secret, code, row.lastStep);
  if (step !== null) {
    await execute("UPDATE users SET totp_last_step = ? WHERE id = ?", [step, userId]);
    return true;
  }
  if (!isRecoveryCode(code)) return false;
  const hash = recoveryCodeHash(code);
  const rows = await query<RowDataPacket[]>(
    "SELECT id FROM totp_recovery WHERE user_id = ? AND code_hash = ? AND used_at IS NULL",
    [userId, hash],
  );
  if (!rows[0]) return false;
  await execute("UPDATE totp_recovery SET used_at = NOW() WHERE id = ?", [rows[0].id]);
  return true;
}

export async function clearTwoFactor(userId: string) {
  await migrate();
  await execute(
    "UPDATE users SET totp_secret_enc = NULL, totp_pending_enc = NULL, totp_enabled = 0, totp_last_step = NULL WHERE id = ?",
    [userId],
  );
  await execute("DELETE FROM totp_recovery WHERE user_id = ?", [userId]);
  await execute("DELETE FROM login_challenges WHERE user_id = ?", [userId]);
}

export async function createLoginChallenge(userId: string, kind: ChallengeKind, deviceName: string | null) {
  await migrate();
  await execute("DELETE FROM login_challenges WHERE expires_at < NOW() OR (user_id = ? AND kind = ?)", [userId, kind]);
  const token = randomBytes(32).toString("hex");
  await execute(
    "INSERT INTO login_challenges (token_hash, user_id, kind, device_name, expires_at) VALUES (?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL 5 MINUTE))",
    [sha256Hex(token), userId, kind, deviceName],
  );
  return token;
}

export async function readLoginChallenge(token: string, kind: ChallengeKind) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT user_id, device_name FROM login_challenges WHERE token_hash = ? AND kind = ? AND expires_at > NOW()",
    [sha256Hex(token), kind],
  );
  const row = rows[0];
  if (!row) return null;
  return { userId: row.user_id as string, deviceName: typeof row.device_name === "string" ? row.device_name : null };
}

export async function deleteLoginChallenge(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return;
  await migrate();
  await execute("DELETE FROM login_challenges WHERE token_hash = ?", [sha256Hex(token)]);
}

export async function deleteTwoFactorForUser(userId: string) {
  await migrate();
  await execute("DELETE FROM totp_recovery WHERE user_id = ?", [userId]);
  await execute("DELETE FROM login_challenges WHERE user_id = ?", [userId]);
}
