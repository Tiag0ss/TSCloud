import nodemailer from "nodemailer";
import { logger, errorMessage } from "./logger";
import { smtpConfig } from "./smtp";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendMail(to: string, subject: string, text: string, html: string) {
  const smtp = await smtpConfig();
  if (!smtp) return false;
  const useSecure = smtp.port === 465 ? true : smtp.port === 587 ? false : smtp.secure;
  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: useSecure,
      auth: { user: smtp.user, pass: smtp.pass },
      ...(smtp.port === 587 ? { requireTLS: true } : {}),
    });
    await transporter.sendMail({
      from: `"${smtp.fromName.replaceAll('"', "")}" <${smtp.from}>`,
      to,
      subject,
      text,
      html,
    });
    return true;
  } catch (error) {
    logger.error("smtp send failed", { error: errorMessage(error) });
    return false;
  }
}

export function resetPasswordMail(username: string, link: string) {
  const safeName = escapeHtml(username);
  const safeLink = escapeHtml(link);
  const subject = "TSCloud password reset";
  const text = `Hello ${username},\n\nUse this link to reset your TSCloud password. It expires in 1 hour.\n\n${link}\n\nIf you did not ask for this, you can ignore this message.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#111827">
    <h2 style="margin:0 0 16px">Reset your TSCloud password</h2>
    <p>Hello ${safeName},</p>
    <p>Use the link below to choose a new password. It expires in 1 hour.</p>
    <p style="margin:24px 0"><a href="${safeLink}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px">Reset password</a></p>
    <p style="font-size:14px;color:#4b5563">If you did not ask for this, you can ignore this message.</p>
    <p style="font-size:12px;color:#6b7280;word-break:break-all">${safeLink}</p>
  </div>`;
  return { subject, text, html };
}
