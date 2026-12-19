"use client";

import { AdminOverviewLists } from "@/app/admin/_components/AdminOverviewLists";
import { formatSize } from "@/components/drive/format";
import { useI18n } from "@/lib/i18n/provider";

export type AdminOverview = {
  users: number;
  disabled: number;
  admins: number;
  active: number;
  missingEmail: number;
  bytes: number;
  files: number;
  folders: number;
  historyBytes: number;
  historyVersions: number;
  historyAvailable: number;
  grants: number;
  shareLinks: number;
  sessions: number;
  devices: number;
  activityDay: number;
  historyContentDays: number;
  smtpReady: boolean;
  topUsers: { username: string; bytes: number; files: number }[];
  recentUsers: { username: string; role: "user" | "admin"; createdAt: string }[];
};

export function AdminStats({ overview }: { overview: AdminOverview | null }) {
  const { t } = useI18n();
  if (!overview) return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  const attention = [
    overview.smtpReady ? null : t("smtpMissing"),
    overview.missingEmail > 0 ? t("adminMissingEmailLead") : null,
    overview.disabled > 0 ? t("adminDisabledLead") : null,
  ].filter((item): item is string => Boolean(item));
  const cards = [
    { label: t("users"), value: String(overview.users) },
    { label: t("adminActiveUsers"), value: String(overview.active) },
    { label: t("roleAdmin"), value: String(overview.admins) },
    { label: t("statusDisabled"), value: String(overview.disabled) },
    { label: t("adminMissingEmail"), value: String(overview.missingEmail) },
    { label: t("filesCount"), value: String(overview.files) },
    { label: t("foldersCount"), value: String(overview.folders) },
    { label: t("storage"), value: formatSize(overview.bytes) },
    { label: t("adminHistoryStorage"), value: formatSize(overview.historyBytes) },
    { label: t("adminHistoryKept"), value: `${overview.historyAvailable} / ${overview.historyVersions}` },
    { label: t("historyRetention"), value: String(overview.historyContentDays) },
    { label: t("adminSessions"), value: String(overview.sessions) },
    { label: t("adminDevices"), value: String(overview.devices) },
    { label: t("adminGrants"), value: String(overview.grants) },
    { label: t("adminPublicLinks"), value: String(overview.shareLinks) },
    { label: t("adminActivityDay"), value: String(overview.activityDay) },
    { label: t("adminSmtpStatus"), value: overview.smtpReady ? t("adminSmtpReady") : t("adminSmtpOff") },
  ];
  return (
    <div className="flex flex-col gap-4">
      {attention.length > 0 ? (
        <section className="rounded-2xl border bg-card p-4">
          <h2 className="text-sm font-medium">{t("adminAttention")}</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {attention.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl border bg-card px-4 py-3">
            <p className="text-xs text-muted-foreground">{card.label}</p>
            <p className="mt-1 text-lg font-semibold">{card.value}</p>
          </div>
        ))}
      </div>
      <AdminOverviewLists overview={overview} />
    </div>
  );
}
