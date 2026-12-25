"use client";

import { AuthShell } from "@tiag0ss/tsui";
import { useState } from "react";
import { SetupBackup } from "@/components/SetupBackup";
import { SetupInstallForm } from "@/components/SetupInstallForm";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

export function SetupScreen({
  hasExistingData,
  onInstalled,
}: {
  hasExistingData: boolean;
  onInstalled: () => void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"generate" | "restore">(hasExistingData ? "restore" : "generate");
  const [restoreKey, setRestoreKey] = useState("");
  const [protect, setProtect] = useState(true);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [masterKey, setMasterKey] = useState("");
  const [saved, setSaved] = useState(false);
  const [step, setStep] = useState<"form" | "backup">("form");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function prepare(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (protect && password.length < 8) {
      setError(t("passwordTooShort"));
      return;
    }
    if (protect && password !== confirm) {
      setError(t("setupPasswordMismatch"));
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "prepare", mode: hasExistingData ? "restore" : mode, restoreKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error === "existing_data" ? t("setupExistingData") : data.error === "invalid_key" ? t("setupInvalidKey") : t("error"));
        return;
      }
      if (typeof data.masterKey === "string") {
        setMasterKey(data.masterKey);
        setSaved(false);
        setStep("backup");
        return;
      }
      setBusy(false);
      await commit(true);
      return;
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }

  async function commit(backupSaved: boolean) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "commit", password, confirm, backupSaved, protect }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error === "setup_closed" ? t("setupClosed") : t("error"));
        return;
      }
      onInstalled();
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="tscloud-auth-page relative isolate min-h-screen overflow-hidden bg-[url('/brand/login.svg')] bg-cover bg-center">
      <div className="absolute inset-0 bg-background/40 dark:bg-background/62" aria-hidden />
      <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
        <UserMenu align="end" />
      </div>
      <AuthShell title={t("setupTitle")} description={t("setupLead")} brand={t("appName")} logoUrl="/brand/mark.svg">
        {step === "backup" ? (
          <SetupBackup
            masterKey={masterKey}
            saved={saved}
            busy={busy}
            error={error}
            onSaved={setSaved}
            onBack={() => {
              setStep("form");
              setError("");
            }}
            onConfirm={() => commit(saved)}
          />
        ) : (
          <SetupInstallForm
            mode={mode}
            hasExistingData={hasExistingData}
            restoreKey={restoreKey}
            protect={protect}
            password={password}
            confirm={confirm}
            busy={busy}
            error={error}
            onMode={setMode}
            onRestoreKey={setRestoreKey}
            onProtect={setProtect}
            onPassword={setPassword}
            onConfirm={setConfirm}
            onSubmit={prepare}
          />
        )}
      </AuthShell>
    </main>
  );
}
