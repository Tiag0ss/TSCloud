export type WhatsNewEntry = {
  version: string;
  date?: string | null;
  title?: string;
  items: string[];
};

export type WhatsNewPayload = {
  currentVersion: string;
  lastSeenAppVersion: string | null;
  entries: WhatsNewEntry[];
};

function dismissKey(version: string) {
  return `tscloud.whatsNew.dismissed.${version}`;
}

export function wasWhatsNewDismissedThisSession(version: string) {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(dismissKey(version)) === "1";
  } catch {
    return false;
  }
}

export function markWhatsNewDismissedThisSession(version: string) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(dismissKey(version), "1");
  } catch {
    return;
  }
}

export async function fetchWhatsNew(options: { full?: boolean; since?: string } = {}) {
  const params = new URLSearchParams();
  if (options.full) params.set("full", "1");
  if (options.since) params.set("since", options.since);
  const qs = params.toString();
  const res = await fetch(`/api/whats-new${qs ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error("whats-new");
  return (await res.json()) as WhatsNewPayload;
}

export async function acknowledgeWhatsNewSeen() {
  const res = await fetch("/api/whats-new/seen", { method: "PATCH" });
  if (!res.ok) throw new Error("whats-new-seen");
  const data = (await res.json()) as { lastSeenAppVersion: string };
  return data.lastSeenAppVersion;
}
