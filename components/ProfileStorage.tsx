"use client";

import { formatSize } from "@/components/drive/format";
import { useI18n } from "@/lib/i18n/provider";

export function ProfileStorage({
  storageBytes,
  quotaBytes,
}: {
  storageBytes: number;
  quotaBytes: number | null;
}) {
  const { t } = useI18n();
  const used = formatSize(storageBytes);
  const limit = quotaBytes === null ? t("quotaUnlimited") : formatSize(quotaBytes);
  const ratio = quotaBytes && quotaBytes > 0 ? Math.min(1, storageBytes / quotaBytes) : 0;
  const over = Boolean(quotaBytes && storageBytes > quotaBytes);

  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
        <div>
          <p className="text-sm font-medium">{t("storage")}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{t("profileStorageLead")}</p>
        </div>
        <p className="text-sm font-medium sm:text-right">
          {used}
          <span className="font-normal text-muted-foreground"> / {limit}</span>
        </p>
      </div>
      {quotaBytes !== null ? (
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)} aria-label={t("storageUsed")}>
          <div className={`h-full rounded-full ${over ? "bg-destructive" : "bg-primary"}`} style={{ width: `${Math.max(ratio * 100, storageBytes > 0 ? 2 : 0)}%` }} />
        </div>
      ) : null}
    </section>
  );
}
