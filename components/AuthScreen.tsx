"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/BrandLogo";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

export function AuthScreen({ onReady }: { onReady: (username: string, role: "user" | "admin") => void }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: mode, username, password }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(
        data.error === "taken"
          ? t("taken")
          : data.error === "invalid"
            ? t("invalidAccount")
            : data.error === "too_many"
              ? t("tooMany")
              : data.error === "disabled"
                ? t("accountDisabled")
                : t("badLogin"),
      );
      return;
    }
    onReady(data.user.username, data.user.role === "admin" ? "admin" : "user");
  }

  return (
    <main className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_28rem]">
      <section className="hidden min-h-screen flex-col justify-between bg-primary px-10 py-10 text-primary-foreground lg:flex">
        <BrandLogo inverted size={40} />
        <div className="max-w-md">
          <h1 className="text-4xl font-semibold tracking-tight">{t("tagline")}</h1>
          <p className="mt-4 text-sm text-primary-foreground/80">{t("clientsBody")}</p>
        </div>
        <span />
      </section>
      <section className="flex flex-col justify-center px-4 py-10 sm:px-8">
        <div className="mb-6 flex items-start justify-between gap-3 lg:hidden">
          <BrandLogo size={36} showTagline />
          <UserMenu />
        </div>
        <div className="mb-6 hidden justify-end lg:flex">
          <UserMenu />
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border bg-card p-6 shadow-sm">
          <div className="flex gap-2">
            <Button type="button" variant={mode === "login" ? "default" : "outline"} onClick={() => setMode("login")}>
              {t("login")}
            </Button>
            <Button type="button" variant={mode === "register" ? "default" : "outline"} onClick={() => setMode("register")}>
              {t("register")}
            </Button>
          </div>
          <Label htmlFor="username">{t("username")}</Label>
          <Input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" />
          <Label htmlFor="password">{t("password")}</Label>
          <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" disabled={busy}>
            {busy ? t("loading") : mode === "login" ? t("login") : t("register")}
          </Button>
        </form>
      </section>
    </main>
  );
}
