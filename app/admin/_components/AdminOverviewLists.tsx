"use client";

import { formatSize, formatWhen } from "@/components/drive/format";
import type { AdminOverview } from "@/app/admin/_components/AdminStats";
import { useI18n } from "@/lib/i18n/provider";

export function AdminOverviewLists({ overview }: { overview: AdminOverview }) {
  const { t, locale } = useI18n();
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="overflow-x-auto rounded-2xl border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-medium">{t("adminTopStorage")}</h2>
        {overview.topUsers.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">{t("adminNoAccounts")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">{t("username")}</th>
                <th className="px-4 py-2 font-medium">{t("filesCount")}</th>
                <th className="px-4 py-2 text-right font-medium">{t("storage")}</th>
              </tr>
            </thead>
            <tbody>
              {overview.topUsers.map((user) => (
                <tr key={user.username} className="border-b last:border-0">
                  <td className="px-4 py-2.5 font-medium">{user.username}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{user.files}</td>
                  <td className="px-4 py-2.5 text-right text-muted-foreground">{formatSize(user.bytes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="overflow-x-auto rounded-2xl border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-medium">{t("adminNewest")}</h2>
        {overview.recentUsers.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">{t("adminNoAccounts")}</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">{t("username")}</th>
                <th className="px-4 py-2 font-medium">{t("role")}</th>
                <th className="px-4 py-2 text-right font-medium">{t("created")}</th>
              </tr>
            </thead>
            <tbody>
              {overview.recentUsers.map((user) => (
                <tr key={`${user.username}-${user.createdAt}`} className="border-b last:border-0">
                  <td className="px-4 py-2.5 font-medium">{user.username}</td>
                  <td className="px-4 py-2.5 text-muted-foreground">{user.role === "admin" ? t("roleAdmin") : t("roleUser")}</td>
                  <td className="px-4 py-2.5 text-right text-muted-foreground">{formatWhen(user.createdAt, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
