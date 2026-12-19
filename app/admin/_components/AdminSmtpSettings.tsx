"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/provider";

export function AdminSmtpSettings() {
  const { t } = useI18n();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("587");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [from, setFrom] = useState("");
  const [fromName, setFromName] = useState("TSCloud");
  const [secure, setSecure] = useState(false);
  const [passwordSet, setPasswordSet] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin/settings")
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok || !data.smtp) {
          setError(t("error"));
          return;
        }
        setHost(data.smtp.host ?? "");
        setPort(String(data.smtp.port ?? 587));
        setUser(data.smtp.user ?? "");
        setFrom(data.smtp.from ?? "");
        setFromName(data.smtp.fromName || "TSCloud");
        setSecure(Boolean(data.smtp.secure));
        setPasswordSet(Boolean(data.smtp.passwordSet));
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
            smtp: { host, port: Number(port), user, password, from, fromName, secure },
          }),
        });
        const data = await res.json();
        setBusy(false);
        if (!res.ok) {
          setError(t("error"));
          return;
        }
        setPassword("");
        setPasswordSet(Boolean(data.smtp?.passwordSet));
        setSaved(true);
      }}
    >
      <h2 className="font-medium">{t("smtp")}</h2>
      <p className="text-sm text-muted-foreground">{t("smtpLead")}</p>
      <Label htmlFor="smtp-host">{t("smtpHost")}</Label>
      <Input id="smtp-host" value={host} onChange={(e) => setHost(e.target.value)} />
      <Label htmlFor="smtp-port">{t("smtpPort")}</Label>
      <Input id="smtp-port" type="number" min={1} max={65535} value={port} onChange={(e) => setPort(e.target.value)} />
      <Label htmlFor="smtp-user">{t("smtpUser")}</Label>
      <Input id="smtp-user" value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" />
      <Label htmlFor="smtp-password">{t("smtpPassword")}</Label>
      <Input id="smtp-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      {passwordSet ? <p className="text-xs text-muted-foreground">{t("smtpPasswordSet")}</p> : null}
      <Label htmlFor="smtp-from">{t("smtpFrom")}</Label>
      <Input id="smtp-from" type="email" value={from} onChange={(e) => setFrom(e.target.value)} />
      <Label htmlFor="smtp-from-name">{t("smtpFromName")}</Label>
      <Input id="smtp-from-name" value={fromName} onChange={(e) => setFromName(e.target.value)} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={secure} onChange={(e) => setSecure(e.target.checked)} />
        {t("smtpSecure")}
      </label>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {saved ? <p className="text-sm text-muted-foreground">{t("settingsSaved")}</p> : null}
      <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
    </form>
  );
}
