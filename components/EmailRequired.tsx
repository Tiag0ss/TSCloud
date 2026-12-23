"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandLogo } from "@/components/BrandLogo";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function EmailRequired({ onSaved }: { onSaved: (email: string) => void }) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form
        className="flex w-full max-w-md flex-col gap-3 rounded-2xl border bg-card p-6 shadow-sm"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          let res: Response;
          try {
            res = await postEncryptedAuth("/api/auth", { action: "email", email });
          } catch {
            setBusy(false);
            setError(t("secureLoginRequired"));
            return;
          }
          const data = await res.json();
          setBusy(false);
          if (!res.ok) {
            setError(data.error === "email_taken" ? t("emailTaken") : t("invalidAccount"));
            return;
          }
          onSaved(typeof data.user?.email === "string" ? data.user.email : email);
        }}
      >
        <BrandLogo size={32} />
        <h1 className="text-lg font-semibold">{t("needEmail")}</h1>
        <p className="text-sm text-muted-foreground">{t("needEmailLead")}</p>
        <Label htmlFor="account-email">{t("email")}</Label>
        <Input id="account-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button type="submit" disabled={busy}>{busy ? t("loading") : t("saveEmail")}</Button>
      </form>
    </main>
  );
}
