"use client";

import { useI18n } from "@/lib/i18n/provider";

export function SyncAppsPanel() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">{t("downloadsLead")}</p>
      <p>{t("clientsBody")}</p>
      <p className="text-sm text-muted-foreground">{t("conflictNote")}</p>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-medium">{t("linuxClient")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("runClient")}</p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3 text-sm">node desktop/client.mjs</pre>
      </section>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-medium">{t("windowsClient")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("runClient")}</p>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3 text-sm">node desktop/client.mjs</pre>
      </section>
    </div>
  );
}
