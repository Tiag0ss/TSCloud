"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatWhen } from "@/components/drive/format";
import { useI18n } from "@/lib/i18n/provider";

type SessionItem = {
  id: string;
  createdAt: string | null;
  expiresAt: string;
  userAgent: string | null;
  ip: string | null;
  current: boolean;
};

type DeviceItem = {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string;
  ip: string | null;
};

function agentLabel(value: string | null, fallback: string) {
  if (!value) return fallback;
  const ua = value.trim();
  const browser = /Cursor/i.test(ua) ? "Cursor"
    : /Edg\//i.test(ua) ? "Edge"
      : /Firefox\//i.test(ua) ? "Firefox"
        : /Chrome\//i.test(ua) ? "Chrome"
          : /Safari\//i.test(ua) ? "Safari"
            : null;
  const system = /Android/i.test(ua) ? "Android"
    : /iPhone|iPad/i.test(ua) ? "iOS"
      : /Mac OS X|Macintosh/i.test(ua) ? "macOS"
        : /Windows/i.test(ua) ? "Windows"
          : /Linux/i.test(ua) ? "Linux"
            : null;
  const label = [browser, system].filter(Boolean).join(" · ");
  return label || fallback;
}

export function ProfileSessions() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionItem[] | null>(null);
  const [devices, setDevices] = useState<DeviceItem[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth/sessions")
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setError(t("error"));
          setSessions([]);
          setDevices([]);
          return;
        }
        setError("");
        setSessions(Array.isArray(data.sessions) ? data.sessions : []);
        setDevices(Array.isArray(data.devices) ? data.devices : []);
      })
      .catch(() => {
        if (cancelled) return;
        setError(t("error"));
        setSessions([]);
        setDevices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [t, reloadKey]);

  async function revoke(kind: "session" | "device", id: string) {
    setBusyId(id);
    setError("");
    const res = await fetch("/api/auth/sessions", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, id }),
    });
    const data = await res.json();
    setBusyId("");
    if (!res.ok) {
      setError(t("error"));
      return;
    }
    if (data.current) {
      router.replace("/");
      router.refresh();
      return;
    }
    setReloadKey((value) => value + 1);
  }

  return (
    <section className="rounded-2xl border bg-card p-5">
      <h2 className="font-medium">{t("sessionsDevices")}</h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">{t("sessionsDevicesLead")}</p>
      {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}
      {!sessions || !devices ? <p className="text-sm text-muted-foreground">{t("loading")}</p> : null}
      {sessions ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-medium">{t("webSessions")}</h3>
          {sessions.length === 0 ? <p className="text-sm text-muted-foreground">{t("noSessions")}</p> : null}
          <ul className="flex flex-col gap-2">
            {sessions.map((session) => (
              <li key={session.id} className="flex flex-col gap-2 rounded-xl border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm">
                    {agentLabel(session.userAgent, t("unknownBrowser"))}
                    {session.current ? ` · ${t("currentSession")}` : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {session.ip && session.ip !== "local" ? `${session.ip} · ` : ""}
                    {session.createdAt ? formatWhen(session.createdAt, locale) : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyId === session.id}
                  onClick={() => void revoke("session", session.id)}
                >
                  {session.current ? t("logout") : t("revokeSession")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {devices ? (
        <div className="mt-5 flex flex-col gap-3">
          <h3 className="text-sm font-medium">{t("syncDevices")}</h3>
          {devices.length === 0 ? <p className="text-sm text-muted-foreground">{t("noDevices")}</p> : null}
          <ul className="flex flex-col gap-2">
            {devices.map((device) => (
              <li key={device.id} className="flex flex-col gap-2 rounded-xl border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm">{device.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {device.ip && device.ip !== "local" ? `${device.ip} · ` : ""}
                    {formatWhen(device.lastSeenAt || device.createdAt, locale)}
                    {device.expiresAt ? ` · ${t("deviceExpires")} ${formatWhen(device.expiresAt, locale)}` : ""}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyId === device.id}
                  onClick={() => void revoke("device", device.id)}
                >
                  {t("revokeDevice")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
