"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthTotpForm } from "@/components/AuthTotpForm";
import { BrandLogo } from "@/components/BrandLogo";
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
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState("");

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

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-[url('/brand/login.svg')] bg-cover bg-center">
      <div className="absolute inset-0 bg-background/40 dark:bg-background/62" aria-hidden />
      <div className="relative grid min-h-screen lg:grid-cols-[minmax(0,1fr)_28rem]">
        <section className="hidden min-h-screen flex-col justify-between px-10 py-10 text-foreground lg:flex">
          <BrandLogo size={40} />
          <div className="max-w-md">
            <h1 className="text-4xl font-semibold tracking-tight">{t("tagline")}</h1>
            <p className="mt-4 text-sm text-foreground/80">{t("clientsBody")}</p>
          </div>
          <span />
        </section>
        <section className="flex flex-col justify-center px-4 py-10 sm:px-8 lg:border-l lg:border-border/50 lg:bg-background/60 lg:backdrop-blur-md">
          <div className="mb-6 flex items-start justify-between gap-3 lg:hidden">
            <BrandLogo size={36} showTagline />
            <UserMenu />
          </div>
          <div className="mb-6 hidden justify-end lg:flex">
            <UserMenu />
          </div>
          {challenge ? (
            <AuthTotpForm
              challenge={challenge}
              onReady={onReady}
              onCancel={() => {
                setChallenge("");
                setError("");
              }}
            />
          ) : (
          <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border bg-card p-6 shadow-sm">
            {activeMode === "forgot" ? (
              <>
                <h1 className="font-medium">{t("resetPassword")}</h1>
                <p className="text-sm text-muted-foreground">{t("forgotPasswordLead")}</p>
              </>
            ) : registrationOpen ? (
              <div className="flex gap-2">
                <Button type="button" variant={activeMode === "login" ? "default" : "outline"} onClick={() => setMode("login")}>
                  {t("login")}
                </Button>
                <Button type="button" variant={activeMode === "register" ? "default" : "outline"} onClick={() => setMode("register")}>
                  {t("register")}
                </Button>
              </div>
            ) : (
              <h1 className="font-medium">{t("login")}</h1>
            )}
            <Label htmlFor="username">{activeMode === "login" || activeMode === "forgot" ? t("usernameOrEmail") : t("username")}</Label>
            <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
            {activeMode === "register" ? (
              <>
                <Label htmlFor="email">{t("email")}</Label>
                <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              </>
            ) : null}
            {activeMode === "forgot" ? null : (
              <>
                <Label htmlFor="password">{t("password")}</Label>
                <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={activeMode === "login" ? "current-password" : "new-password"} />
              </>
            )}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
            <Button type="submit" disabled={busy}>
              {busy ? t("loading") : activeMode === "login" ? t("login") : activeMode === "register" ? t("register") : t("resetPassword")}
            </Button>
            {activeMode === "login" ? (
              <button type="button" className="text-left text-sm text-muted-foreground hover:text-foreground" onClick={() => { setMode("forgot"); setError(""); setNotice(""); }}>
                {t("forgotPassword")}
              </button>
            ) : null}
            {activeMode === "forgot" ? (
              <button type="button" className="text-left text-sm text-muted-foreground hover:text-foreground" onClick={() => { setMode("login"); setError(""); setNotice(""); }}>
                {t("login")}
              </button>
            ) : null}
          </form>
          )}
        </section>
      </div>
    </main>
  );
}
