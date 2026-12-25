"use client";

import { useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { DriveApp } from "@/components/DriveApp";
import { EmailRequired } from "@/components/EmailRequired";
import { LockedScreen } from "@/components/LockedScreen";
import { SetupScreen } from "@/components/SetupScreen";
import { TotpRequired } from "@/components/TotpRequired";
import { useI18n } from "@/lib/i18n/provider";

type SessionUser = { username: string; role: "user" | "admin"; email: string | null; totpSetupRequired: boolean };
type Gate = "loading" | "setup" | "locked" | "app";

export function HomeGate() {
  const { t } = useI18n();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [hasExistingData, setHasExistingData] = useState(false);
  const [gate, setGate] = useState<Gate>("loading");

  useEffect(() => {
    fetch("/api/setup")
      .then((res) => res.json())
      .then(async (status) => {
        setHasExistingData(status.hasExistingData === true);
        if (status.setupRequired === true) {
          setGate("setup");
          return;
        }
        if (status.locked === true) {
          setGate("locked");
          return;
        }
        const res = await fetch("/api/auth");
        const data = await res.json();
        setUser(
          data.user
            ? {
                username: data.user.username,
                role: data.user.role === "admin" ? "admin" : "user",
                email: typeof data.user.email === "string" ? data.user.email : null,
                totpSetupRequired: data.user.totpSetupRequired === true,
              }
            : null,
        );
        setRegistrationOpen(data.registrationOpen === true);
        setGate("app");
      })
      .catch(() => setGate("app"));
  }, []);

  if (gate === "loading") return <p className="flex min-h-full items-center justify-center text-muted-foreground">{t("loading")}</p>;
  if (gate === "setup") {
    return <SetupScreen hasExistingData={hasExistingData} onInstalled={() => window.location.reload()} />;
  }
  if (gate === "locked") return <LockedScreen setupRequired={false} />;
  if (!user) {
    return (
      <AuthScreen
        registrationOpen={registrationOpen}
        onReady={(username, role, email, totpSetupRequired) => setUser({ username, role, email, totpSetupRequired: totpSetupRequired === true })}
      />
    );
  }
  if (user.totpSetupRequired) {
    return <TotpRequired onReady={() => window.location.reload()} />;
  }
  if (!user.email) {
    return <EmailRequired onSaved={(email) => setUser({ ...user, email })} />;
  }
  return (
    <DriveApp
      username={user.username}
      isAdmin={user.role === "admin"}
      onLogout={async () => {
        await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
        setUser(null);
      }}
    />
  );
}
