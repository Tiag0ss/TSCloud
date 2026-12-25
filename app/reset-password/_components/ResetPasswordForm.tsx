"use client";

import { Button, Label, PasswordInput } from "@tiag0ss/tsui";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function ResetPasswordForm() {
  const { t } = useI18n();
  const params = useSearchParams();
  const token = params.get("token")?.trim() ?? "";
  const [valid, setValid] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/auth/reset?token=${encodeURIComponent(token)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setValid(Boolean(data.valid));
      })
      .catch(() => {
        if (!cancelled) setValid(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (valid === null) return <p className="text-muted-foreground">{t("loading")}</p>;
  if (!valid) return <p className="text-sm text-destructive">{t("resetTokenInvalid")}</p>;
  if (done) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm">{t("passwordUpdated")}</p>
        <Link href="/" className="text-sm text-primary hover:underline">{t("login")}</Link>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (password !== confirm) {
          setError(t("passwordsDoNotMatch"));
          return;
        }
        setBusy(true);
        setError("");
        let res: Response;
        try {
          res = await postEncryptedAuth("/api/auth/reset", { token, password });
        } catch {
          setBusy(false);
          setError(t("secureLoginRequired"));
          return;
        }
        const data = await res.json();
        setBusy(false);
        if (!res.ok) {
          setError(data.error === "invalid_token" ? t("resetTokenInvalid") : t("invalidAccount"));
          return;
        }
        setDone(true);
      }}
    >
      <p className="text-sm text-muted-foreground">{t("resetPasswordLead")}</p>
      <Label htmlFor="new-password">{t("newPassword")}</Label>
      <PasswordInput id="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
      <Label htmlFor="confirm-password">{t("confirmPassword")}</Label>
      <PasswordInput id="confirm-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={busy}>{busy ? t("loading") : t("resetPassword")}</Button>
    </form>
  );
}

export function ResetPasswordShell() {
  const { t } = useI18n();
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border bg-card p-6 shadow-sm">
        <BrandLogo size={32} />
        <h1 className="text-lg font-semibold">{t("resetPassword")}</h1>
        <ResetPasswordForm />
      </div>
    </main>
  );
}
