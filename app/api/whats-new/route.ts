import { requireUser } from "@/lib/guard";
import { json } from "@/lib/http";
import { normalizeVersion } from "@/lib/changelogFilter";
import { buildWhatsNewEntries, getCurrentAppVersion, getUserLastSeenAppVersion } from "@/lib/whatsNew";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;

  const url = new URL(request.url);
  const fullRaw = String(url.searchParams.get("full") ?? "").toLowerCase();
  const full = fullRaw === "1" || fullRaw === "true";
  const sinceQuery = normalizeVersion(url.searchParams.get("since"));
  const lastSeenAppVersion = await getUserLastSeenAppVersion(auth.user.id);
  const currentVersion = getCurrentAppVersion();

  return json({
    currentVersion,
    lastSeenAppVersion,
    entries: buildWhatsNewEntries(full, lastSeenAppVersion, sinceQuery),
  });
}
