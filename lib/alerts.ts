import { clearFailures, noteFailure, tooManyAttempts } from "./attempts";
import { sendMail } from "./mail";
import type { UserRecord } from "./users";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function alertMail(username: string, title: string, lines: string[]) {
  const safeName = escapeHtml(username);
  const text = `Hello ${username},\n\n${lines.join("\n")}\n\nIf this was you, you can ignore this message. If it was not you, change your password and revoke unknown sessions.`;
  const htmlLines = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111827">
    <h2 style="margin:0 0 16px">${escapeHtml(title)}</h2>
    <p>Hello ${safeName},</p>
    ${htmlLines}
    <p style="font-size:14px;color:#4b5563">If this was you, you can ignore this message. If it was not you, change your password and revoke unknown sessions.</p>
  </div>`;
  return { subject: title, text, html };
}

async function sendAccountAlert(user: Pick<UserRecord, "email" | "username">, title: string, lines: string[]) {
  if (!user.email) return;
  const mail = alertMail(user.username, title, lines);
  await sendMail(user.email, mail.subject, mail.text, mail.html);
}

export async function alertFailedLogin(user: Pick<UserRecord, "id" | "email" | "username">, ip: string) {
  const key = `alert:fail:${user.id}`;
  if (await tooManyAttempts(key, 1)) return;
  await noteFailure(key);
  const when = new Date().toISOString();
  await sendAccountAlert(user, "TSCloud failed sign-in", [
    `There was a failed sign-in attempt on your TSCloud account at ${when}.`,
    `Address: ${ip || "unknown"}.`,
  ]);
}

export async function alertNewSyncDevice(
  user: Pick<UserRecord, "email" | "username">,
  deviceName: string,
  ip: string,
) {
  const when = new Date().toISOString();
  await sendAccountAlert(user, "TSCloud new sync device", [
    `A new sync device was added to your TSCloud account at ${when}.`,
    `Device: ${deviceName || "computer"}.`,
    `Address: ${ip || "unknown"}.`,
  ]);
}

export async function clearFailedLoginAlert(userId: string) {
  await clearFailures(`alert:fail:${userId}`);
}
