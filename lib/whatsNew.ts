import type { RowDataPacket } from "mysql2";
import changelog from "@/docs/whats-new/changelog.json";
import pkg from "@/package.json";
import {
  type ChangelogEntry,
  type ChangelogFile,
  filterChangelogEntries,
  normalizeVersion,
} from "@/lib/changelogFilter";
import { execute, query } from "@/lib/db";

export type { ChangelogEntry };

export function getCurrentAppVersion() {
  return normalizeVersion(pkg.version) || "0.0.0";
}

export function loadChangelogFile(): ChangelogFile {
  const versions = Array.isArray(changelog?.versions) ? changelog.versions : [];
  return { versions };
}

export async function getUserLastSeenAppVersion(userId: string) {
  const rows = await query<RowDataPacket[]>(
    "SELECT last_seen_app_version FROM users WHERE id = ?",
    [userId],
  );
  if (!rows[0]) return null;
  return normalizeVersion(rows[0].last_seen_app_version as string | null);
}

export async function setUserLastSeenAppVersion(userId: string, version: string) {
  const normalized = normalizeVersion(version);
  if (!normalized) throw new Error("Invalid app version");
  await execute("UPDATE users SET last_seen_app_version = ? WHERE id = ?", [normalized, userId]);
}

export function buildWhatsNewEntries(
  full: boolean,
  lastSeenAppVersion: string | null,
  sinceQuery: string | null,
): ChangelogEntry[] {
  const currentVersion = getCurrentAppVersion();
  const file = loadChangelogFile();
  if (full) return filterChangelogEntries(file.versions, currentVersion, { full: true });
  const since = sinceQuery != null ? sinceQuery : lastSeenAppVersion;
  return filterChangelogEntries(file.versions, currentVersion, { since, full: false });
}
