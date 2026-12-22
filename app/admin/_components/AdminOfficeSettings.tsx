"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/provider";

export function AdminOfficeSettings() {
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [internalUrl, setInternalUrl] = useState("");
  const [appInternalUrl, setAppInternalUrl] = useState("");
  const [jwtSecret, setJwtSecret] = useState("");
  const [jwtSecretSet, setJwtSecretSet] = useState(false);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings")
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok || !data.office) {
          setError(t("error"));
          return;
        }
        setUrl(data.office.url ?? "");
        setInternalUrl(data.office.internalUrl ?? "");
        setAppInternalUrl(data.office.appInternalUrl ?? "");
        setJwtSecretSet(Boolean(data.office.jwtSecretSet));
        setReachable(typeof data.office.reachable === "boolean" ? data.office.reachable : null);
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
          body: JSON.stringify({
            office: { url, internalUrl, appInternalUrl, jwtSecret },
          }),
        });
        const data = await res.json();
        setBusy(false);
        if (!res.ok) {
          setError(t("error"));
          return;
        }
        setJwtSecret("");
        setJwtSecretSet(Boolean(data.office?.jwtSecretSet));
        setReachable(typeof data.office?.reachable === "boolean" ? data.office.reachable : null);
        setSaved(true);
      }}
    >
      <h2 className="font-medium">{t("officeSettings")}</h2>
      <p className="text-sm text-muted-foreground">{t("officeSettingsLead")}</p>
      <Label htmlFor="office-url">{t("officeUrl")}</Label>
      <Input
        id="office-url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="http://127.0.0.1:8088"
        autoComplete="off"
      />
      <Label htmlFor="office-internal-url">{t("officeInternalUrl")}</Label>
      <Input
        id="office-internal-url"
        value={internalUrl}
        onChange={(e) => setInternalUrl(e.target.value)}
        placeholder="http://onlyoffice"
        autoComplete="off"
      />
      <p className="text-xs text-muted-foreground">{t("officeInternalUrlHint")}</p>
      <Label htmlFor="office-app-url">{t("officeAppInternalUrl")}</Label>
      <Input
        id="office-app-url"
        value={appInternalUrl}
        onChange={(e) => setAppInternalUrl(e.target.value)}
        placeholder="http://app:43127"
        autoComplete="off"
      />
      <p className="text-xs text-muted-foreground">{t("officeAppInternalUrlHint")}</p>
      <Label htmlFor="office-jwt">{t("officeJwtSecret")}</Label>
      <Input
        id="office-jwt"
        type="password"
        value={jwtSecret}
        onChange={(e) => setJwtSecret(e.target.value)}
        autoComplete="new-password"
      />
      {jwtSecretSet ? <p className="text-xs text-muted-foreground">{t("officeJwtSecretSet")}</p> : null}
      {reachable === true ? <p className="text-sm text-muted-foreground">{t("officeReachable")}</p> : null}
      {reachable === false ? <p className="text-sm text-destructive">{t("officeUnreachable")}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {saved ? <p className="text-sm text-muted-foreground">{t("settingsSaved")}</p> : null}
      <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
    </form>
  );
}
