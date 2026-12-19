import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { getCurrentAppVersion, setUserLastSeenAppVersion } from "@/lib/whatsNew";

export async function PATCH(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;

  const currentVersion = getCurrentAppVersion();
  await setUserLastSeenAppVersion(auth.user.id, currentVersion);
  return json({ lastSeenAppVersion: currentVersion });
}
