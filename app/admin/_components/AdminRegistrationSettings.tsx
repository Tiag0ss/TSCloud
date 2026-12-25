"use client";

import { Button, Checkbox } from "@tiag0ss/tsui";
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";

export function AdminRegistrationSettings() {
  const { t } = useI18n();
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings")
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok || typeof data.allowRegistration !== "boolean") {
          setError(t("error"));
          return;
        }
        setEnabled(data.allowRegistration);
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
        const res = await fetch("/api/admin/settings", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ allowRegistration: enabled }),
        });
        const data = await res.json();
        setBusy(false);
        if (!res.ok || typeof data.allowRegistration !== "boolean") {
          setError(t("error"));
          return;
        }
        setEnabled(data.allowRegistration);
        setSaved(true);
      }}
    >
      <h2 className="font-medium">{t("allowRegistration")}</h2>
      <p className="text-sm text-muted-foreground">{t("allowRegistrationLead")}</p>
      <Checkbox
        label={t("allowRegistration")}
        checked={enabled}
        onChange={(event) => setEnabled(event.target.checked)}
      />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {saved ? <p className="text-sm text-muted-foreground">{t("settingsSaved")}</p> : null}
      <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
    </form>
  );
}
