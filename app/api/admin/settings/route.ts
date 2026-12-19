import { purgeExpiredVersionContent } from "@/lib/history";
import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { historyContentDays, isHistoryContentDays, isShareLinkDays, setHistoryContentDays, setShareLinkDays, shareLinkDays } from "@/lib/settings";
import { isSmtpInput, saveSmtp, smtpPublic } from "@/lib/smtp";
import { readJsonObject, readNumber, readString } from "@/lib/validate";

function smtpFromBody(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const host = readString(body.host)?.trim() ?? "";
  const port = readNumber(body.port);
  const user = readString(body.user)?.trim() ?? "";
  const password = readString(body.password);
  const from = readString(body.from)?.trim() ?? "";
  const fromName = readString(body.fromName)?.trim() ?? "";
  const secure = body.secure === true;
  if (port === undefined) return null;
  return { host, port, user, password, from, fromName, secure };
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  return json({ historyContentDays: await historyContentDays(), shareLinkDays: await shareLinkDays(), smtp: await smtpPublic() });
}

export async function PATCH(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  if (body.historyContentDays !== undefined) {
    const days = readNumber(body.historyContentDays);
    if (days === undefined || !isHistoryContentDays(days)) return json({ error: "invalid" }, 400);
    await setHistoryContentDays(days);
    await purgeExpiredVersionContent();
  }
  if (body.shareLinkDays !== undefined) {
    const days = readNumber(body.shareLinkDays);
    if (days === undefined || !isShareLinkDays(days)) return json({ error: "invalid" }, 400);
    await setShareLinkDays(days);
  }
  if (body.smtp !== undefined) {
    const smtp = smtpFromBody(body.smtp);
    if (!smtp || !isSmtpInput(smtp)) return json({ error: "invalid" }, 400);
    const current = await smtpPublic();
    if (!smtp.password && !current.passwordSet) return json({ error: "invalid" }, 400);
    if (smtp.password !== undefined && smtp.password.length > 255) return json({ error: "invalid" }, 400);
    await saveSmtp({
      host: smtp.host,
      port: smtp.port,
      user: smtp.user,
      password: smtp.password || undefined,
      from: smtp.from,
      fromName: smtp.fromName,
      secure: smtp.secure,
    });
  }
  if (body.historyContentDays === undefined && body.smtp === undefined && body.shareLinkDays === undefined) return json({ error: "invalid" }, 400);
  return json({ historyContentDays: await historyContentDays(), shareLinkDays: await shareLinkDays(), smtp: await smtpPublic() });
}
