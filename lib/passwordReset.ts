import { randomBytes, randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { sha256Hex } from "./crypto";
import { execute, query } from "./db";
import { resetPasswordMail, sendMail } from "./mail";
import { hashPassword } from "./password";
import { smtpConfig } from "./smtp";
import { migrate } from "./schema";
import { findUserById, findUserByLogin, setUserPassword } from "./users";

export async function issuePasswordReset(userId: string, origin: string) {
  const user = await findUserById(userId);
  if (!user || user.disabled || !user.email) return { ok: false as const, error: "no_email" as const };
  if (!(await smtpConfig())) return { ok: false as const, error: "smtp_missing" as const };
  await migrate();
  await execute("DELETE FROM password_resets WHERE user_id = ? OR expires_at < NOW()", [userId]);
  const token = randomBytes(32).toString("hex");
  await execute(
    "INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL 1 HOUR), NOW())",
    [randomUUID(), userId, sha256Hex(token)],
  );
  const link = `${origin.replace(/\/$/, "")}/reset-password?token=${encodeURIComponent(token)}`;
  const mail = resetPasswordMail(user.username, link);
  const sent = await sendMail(user.email, mail.subject, mail.text, mail.html);
  if (!sent) return { ok: false as const, error: "smtp_failed" as const };
  return { ok: true as const };
}

export async function requestPasswordReset(identifier: string, origin: string) {
  const user = await findUserByLogin(identifier);
  if (!user || user.disabled || !user.email) return;
  await issuePasswordReset(user.id, origin);
}

export async function passwordResetValid(token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return false;
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT id FROM password_resets WHERE token_hash = ? AND expires_at > NOW()",
    [sha256Hex(token)],
  );
  return Boolean(rows[0]);
}

export async function consumePasswordReset(token: string, password: string) {
  if (!(await passwordResetValid(token))) return false;
  await migrate();
  const rows = await query<RowDataPacket[]>(
    "SELECT id, user_id FROM password_resets WHERE token_hash = ? AND expires_at > NOW()",
    [sha256Hex(token)],
  );
  const row = rows[0];
  if (!row) return false;
  await setUserPassword(row.user_id as string, await hashPassword(password));
  await execute("DELETE FROM password_resets WHERE user_id = ?", [row.user_id]);
  return true;
}
