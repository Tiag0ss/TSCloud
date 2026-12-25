"use client";

import { useState } from "react";
import { AuthShell } from "@tiag0ss/tsui";
import { AuthCredentialsForm } from "@/components/AuthCredentialsForm";
import { AuthTotpForm } from "@/components/AuthTotpForm";
import { UserMenu } from "@/components/UserMenu";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function AuthScreen({
  onReady,
  registrationOpen,
}: {
  onReady: (username: string, role: "user" | "admin", email: string | null, totpSetupRequired?: boolean) => void;
  registrationOpen: boolean;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const activeMode = !registrationOpen && mode === "register" ? "login" : mode;
  const [step, setStep] = useState<"identity" | "password">("identity");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState("");

  function resetFlow(nextMode: "login" | "register" | "forgot") {
    setMode(nextMode);
    setStep("identity");
    setPassword("");
    setError("");
    setNotice("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    if (activeMode === "forgot") {
      const res = await fetch("/api/auth/forgot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const data = await res.json();
      setBusy(false);
      if (!res.ok) {
        setError(data.error === "too_many" ? t("tooMany") : t("invalidAccount"));
        return;
      }
      setNotice(t("forgotPasswordSent"));
      return;
    }
    let res: Response;
    try {
      res = await postEncryptedAuth(
        "/api/auth",
        activeMode === "register" ? { action: activeMode, username, email, password } : { action: activeMode, username, password },
      );
    } catch {
      setBusy(false);
      setError(t("secureLoginRequired"));
      return;
    }
    const data = await res.json();
    setBusy(false);
    if (data.totpRequired && typeof data.challenge === "string") {
      setPassword("");
      setChallenge(data.challenge);
      return;
    }
    if (!res.ok) {
      setError(
        data.error === "taken"
          ? t("taken")
          : data.error === "email_taken"
            ? t("emailTaken")
            : data.error === "invalid" || data.error === "encryption_required"
              ? t("invalidAccount")
              : data.error === "too_many"
                ? t("tooMany")
                : data.error === "disabled"
                  ? t("accountDisabled")
                    : data.error === "locked"
                    ? t("accountLocked")
                    : data.error === "registration_closed"
                      ? t("registrationClosed")
                      : t("badLogin"),
      );
      return;
    }
    setPassword("");
    window.dispatchEvent(new Event("tscloud-session"));
    onReady(data.user.username, data.user.role === "admin" ? "admin" : "user", data.user.email ?? null, data.user.totpSetupRequired === true);
  }

  const title = challenge
    ? t("twoFactor")
    : activeMode === "forgot"
      ? t("resetPassword")
      : step === "password"
        ? t("enterPassword")
        : activeMode === "register"
          ? t("register")
          : t("login");
  const description = challenge
    ? t("totpLead")
    : activeMode === "forgot"
      ? t("forgotPasswordLead")
      : step === "password"
        ? t("continueAs").replace("{account}", username)
        : activeMode === "login"
          ? t("loginLead")
          : undefined;

  return (
    <main className="tscloud-auth-page relative isolate min-h-screen overflow-hidden bg-[url('/brand/login.svg')] bg-cover bg-center">
      <div className="absolute inset-0 bg-background/40 dark:bg-background/62" aria-hidden />
      <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
        <UserMenu align="end" />
      </div>
      <AuthShell title={title} description={description} brand={t("appName")} logoUrl="/brand/mark.svg">
        {challenge ? (
          <AuthTotpForm
            challenge={challenge}
            onReady={onReady}
            onCancel={() => {
              setChallenge("");
              setStep("identity");
              setPassword("");
              setError("");
            }}
          />
        ) : (
          <AuthCredentialsForm
            mode={activeMode}
            step={step}
            registrationOpen={registrationOpen}
            username={username}
            email={email}
            password={password}
            error={error}
            notice={notice}
            busy={busy}
            onUsername={setUsername}
            onEmail={setEmail}
            onPassword={setPassword}
            onMode={resetFlow}
            onContinue={() => {
              setError("");
              setNotice("");
              setStep("password");
            }}
            onBack={() => {
              setPassword("");
              setError("");
              setStep("identity");
            }}
            onSubmit={submit}
          />
        )}
      </AuthShell>
    </main>
  );
}
