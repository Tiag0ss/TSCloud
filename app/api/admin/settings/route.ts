import { purgeExpiredVersionContent } from "@/lib/history";
import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { onlyOfficeReachable } from "@/lib/office";
import { isOfficeInput, officePublic, saveOffice } from "@/lib/officeSettings";
import { allowRegistration, historyContentDays, isHistoryContentDays, isShareLinkDays, requireUserTotp, setAllowRegistration, setHistoryContentDays, setRequireUserTotp, setShareLinkDays, shareLinkDays } from "@/lib/settings";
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

function officeFromBody(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const url = readString(body.url)?.trim() ?? "";
  const internalUrl = readString(body.internalUrl)?.trim() ?? "";
  const appInternalUrl = readString(body.appInternalUrl)?.trim() ?? "";
  const jwtSecret = readString(body.jwtSecret);
  return { url, internalUrl, appInternalUrl, jwtSecret };
}

async function settingsPayload() {
  const office = await officePublic();
  return {
    historyContentDays: await historyContentDays(),
    shareLinkDays: await shareLinkDays(),
    allowRegistration: await allowRegistration(),
    requireUserTotp: await requireUserTotp(),
    smtp: await smtpPublic(),
    office: { ...office, reachable: office.jwtSecretSet ? await onlyOfficeReachable() : false },
  };
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  return json(await settingsPayload());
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
  if (body.allowRegistration !== undefined) {
    if (typeof body.allowRegistration !== "boolean") return json({ error: "invalid" }, 400);
    await setAllowRegistration(body.allowRegistration);
  }
  if (body.requireUserTotp !== undefined) {
    if (typeof body.requireUserTotp !== "boolean") return json({ error: "invalid" }, 400);
    await setRequireUserTotp(body.requireUserTotp);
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
  if (body.office !== undefined) {
    const office = officeFromBody(body.office);
    if (!office || !isOfficeInput(office)) return json({ error: "invalid" }, 400);
    const current = await officePublic();
    if (!office.jwtSecret && !current.jwtSecretSet) return json({ error: "invalid" }, 400);
    if (office.jwtSecret !== undefined && office.jwtSecret.length > 0 && office.jwtSecret.length < 16) {
      return json({ error: "invalid" }, 400);
    }
    if (office.jwtSecret !== undefined && office.jwtSecret.length > 255) return json({ error: "invalid" }, 400);
    await saveOffice({
      url: office.url,
      internalUrl: office.internalUrl,
      appInternalUrl: office.appInternalUrl,
      jwtSecret: office.jwtSecret || undefined,
    });
  }
  if (
    body.historyContentDays === undefined
    && body.smtp === undefined
    && body.shareLinkDays === undefined
    && body.office === undefined
    && body.allowRegistration === undefined
    && body.requireUserTotp === undefined
  ) {
    return json({ error: "invalid" }, 400);
  }
  return json(await settingsPayload());
}
