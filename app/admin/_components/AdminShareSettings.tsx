"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/provider";

export function AdminShareSettings() {
  const { t } = useI18n();
  const [days, setDays] = useState("0");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings")
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok || typeof data.shareLinkDays !== "number") {
          setError(t("error"));
          return;
        }
        setDays(String(data.shareLinkDays));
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
        const shareLinkDays = Number(days);
        const res = await fetch("/api/admin/settings", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ shareLinkDays }),
        });
        const data = await res.json();
        setBusy(false);
        if (!res.ok) {
          setError(data.error === "invalid" ? t("shareDefaultDaysInvalid") : t("error"));
          return;
        }
        if (typeof data.shareLinkDays === "number") setDays(String(data.shareLinkDays));
        setSaved(true);
      }}
    >
      <h2 className="font-medium">{t("shareExpires")}</h2>
      <p className="text-sm text-muted-foreground">{t("shareDefaultDaysLead")}</p>
      <Label htmlFor="share-link-days">{t("shareDefaultDays")}</Label>
      <Input id="share-link-days" type="number" min={0} max={3650} step={1} value={days} onChange={(event) => setDays(event.target.value)} />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {saved ? <p className="text-sm text-muted-foreground">{t("settingsSaved")}</p> : null}
      <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
    </form>
  );
}
