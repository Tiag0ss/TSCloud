"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";

type Availability = { linux: boolean; windows: boolean };

export function SyncAppsPanel() {
  const { t } = useI18n();
  const [available, setAvailable] = useState<Availability | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/downloads")
      .then((res) => {
        if (!res.ok) throw new Error("downloads");
        return res.json() as Promise<Availability>;
      })
      .then((data) => {
        if (!cancelled) setAvailable(data);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">{t("downloadsLead")}</p>
      <p>{t("clientsBody")}</p>
      <p className="text-sm text-muted-foreground">{t("protectedSkip")}</p>
      <p className="text-sm text-muted-foreground">{t("conflictNote")}</p>
      {error ? <p className="text-sm text-destructive">{t("error")}</p> : null}
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-medium">{t("linuxClient")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("linuxClientBody")}</p>
        {available?.linux ? (
          <a className="mt-3 inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm text-primary-foreground" href="/downloads/TSCloud-x86_64.AppImage">
            {t("downloadApp")}
          </a>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{available ? t("downloadMissing") : t("loading")}</p>
        )}
      </section>
      <section className="rounded-2xl border bg-card p-4">
        <h2 className="font-medium">{t("windowsClient")}</h2>
        <p className="mt-2 text-sm text-muted-foreground">{t("windowsClientBody")}</p>
        {available?.windows ? (
          <a className="mt-3 inline-flex h-8 items-center rounded-lg bg-primary px-3 text-sm text-primary-foreground" href="/downloads/TSCloud-Setup.exe">
            {t("downloadApp")}
          </a>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{available ? t("downloadMissing") : t("loading")}</p>
        )}
      </section>
    </div>
  );
}
