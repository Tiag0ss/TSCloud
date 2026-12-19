"use client";

import { useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { DriveApp } from "@/components/DriveApp";
import { useI18n } from "@/lib/i18n/provider";

export function HomeGate() {
  const { t } = useI18n();
  const [username, setUsername] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    fetch("/api/auth")
      .then((res) => res.json())
      .then((data) => {
        setUsername(data.user?.username ?? null);
        setReady(true);
      })
      .catch(() => setReady(true));
  }, []);

  if (!ready) return <p className="flex min-h-full items-center justify-center text-muted-foreground">{t("loading")}</p>;
  if (!username) return <AuthScreen onReady={setUsername} />;
  return (
    <DriveApp
      username={username}
      onLogout={async () => {
        await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
        setUsername(null);
      }}
    />
  );
}
