import { purgeExpiredVersionContent } from "@/lib/history";
import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { historyContentDays, isHistoryContentDays, setHistoryContentDays } from "@/lib/settings";
import { readJsonObject, readNumber } from "@/lib/validate";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  return json({ historyContentDays: await historyContentDays() });
}

export async function PATCH(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const days = readNumber(body.historyContentDays);
  if (days === undefined || !isHistoryContentDays(days)) return json({ error: "invalid" }, 400);
  await setHistoryContentDays(days);
  await purgeExpiredVersionContent();
  return json({ historyContentDays: days });
}
