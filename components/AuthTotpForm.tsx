"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function AuthTotpForm({
  challenge,
  onReady,
  onCancel,
}: {
  challenge: string;
  onReady: (username: string, role: "user" | "admin", email: string | null, totpSetupRequired?: boolean) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="flex flex-col gap-3 rounded-2xl border bg-card p-6 shadow-sm"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        let res: Response;
        try {
          res = await postEncryptedAuth("/api/auth", { action: "totp", challenge, code });
        } catch {
          setBusy(false);
          setError(t("secureLoginRequired"));
          return;
        }
        const data = await res.json();
        setBusy(false);
        if (!res.ok) {
          setError(
            res.status === 429 ? t("tooMany")
              : data.error === "totp" ? t("wrongTotp")
                : data.error === "locked" ? t("accountLocked")
                  : t("badLogin"),
          );
          return;
        }
        window.dispatchEvent(new Event("tscloud-session"));
        onReady(data.user.username, data.user.role === "admin" ? "admin" : "user", data.user.email ?? null, data.user.totpSetupRequired === true);
      }}
    >
      <h1 className="font-medium">{t("twoFactor")}</h1>
      <p className="text-sm text-muted-foreground">{t("totpLead")}</p>
      <Label htmlFor="totp-code">{t("twoFactorCode")}</Label>
      <Input id="totp-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" inputMode="numeric" />
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <Button type="submit" disabled={busy || !code.trim()}>{busy ? t("loading") : t("login")}</Button>
      <button type="button" className="text-left text-sm text-muted-foreground hover:text-foreground" onClick={onCancel}>
        {t("cancel")}
      </button>
    </form>
  );
}
