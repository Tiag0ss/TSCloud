"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/provider";

export function AdminHistorySettings() {
  const { t } = useI18n();
  const [days, setDays] = useState("30");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings")
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok || typeof data.historyContentDays !== "number") {
          setError(t("error"));
          return;
        }
        setDays(String(data.historyContentDays));
      })
      .catch(() => {
        if (!cancelled) setError(t("error"));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        setSaved(false);
        const historyContentDays = Number(days);
        const res = await fetch("/api/admin/settings", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ historyContentDays }),
        });
        const data = await res.json();
        setBusy(false);
        if (!res.ok) {
          setError(data.error === "invalid" ? t("historyRetentionInvalid") : t("error"));
          return;
        }
        if (typeof data.historyContentDays === "number") setDays(String(data.historyContentDays));
        setSaved(true);
      }}
    >
      <h2 className="font-medium">{t("historyRetention")}</h2>
      <p className="text-sm text-muted-foreground">{t("historyRetentionLead")}</p>
      <Label htmlFor="history-content-days">{t("historyRetentionDays")}</Label>
      <Input
        id="history-content-days"
        type="number"
        min={1}
        max={3650}
        step={1}
        value={days}
        onChange={(event) => setDays(event.target.value)}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {saved ? <p className="text-sm text-muted-foreground">{t("settingsSaved")}</p> : null}
      <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
    </form>
  );
}
