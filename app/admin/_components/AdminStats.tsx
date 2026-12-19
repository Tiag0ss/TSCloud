"use client";

import { formatSize } from "@/components/drive/format";
import { useI18n } from "@/lib/i18n/provider";

export type AdminOverview = {
  users: number;
  disabled: number;
  admins: number;
  bytes: number;
  files: number;
};

export function AdminStats({ overview }: { overview: AdminOverview | null }) {
  const { t } = useI18n();
  if (!overview) return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  const cards = [
    { label: t("users"), value: String(overview.users) },
    { label: t("roleAdmin"), value: String(overview.admins) },
    { label: t("statusDisabled"), value: String(overview.disabled) },
    { label: t("filesCount"), value: String(overview.files) },
    { label: t("storage"), value: formatSize(overview.bytes) },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {cards.map((card) => (
        <div key={card.label} className="rounded-2xl border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground">{card.label}</p>
          <p className="mt-1 text-lg font-semibold">{card.value}</p>
        </div>
      ))}
    </div>
  );
}
