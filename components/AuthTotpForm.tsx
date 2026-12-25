"use client";

import { Banner, Button, Field, InputOtp, Stack, TextBox } from "@tiag0ss/tsui";
import { useEffect, useState } from "react";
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
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canSubmit = recovery ? Boolean(code.trim()) : code.length === 6;

  useEffect(() => {
    if (recovery) {
      document.getElementById("totp-recovery")?.focus();
      return;
    }
    document.querySelector<HTMLInputElement>(".tsui-otp-cell")?.focus();
  }, [recovery]);

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        if (!canSubmit) return;
        setBusy(true);
        setError("");
        let res: Response;
        try {
          res = await postEncryptedAuth("/api/auth", { action: "totp", challenge, code: code.trim() });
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
      <Stack gap={3}>
        {recovery ? (
          <Field label={t("recoveryCode")} htmlFor="totp-recovery">
            <TextBox id="totp-recovery" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
          </Field>
        ) : (
          <Field label={t("twoFactorCode")}>
            <InputOtp value={code} onChange={setCode} disabled={busy} invalid={Boolean(error)} />
          </Field>
        )}
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button type="submit" disabled={busy || !canSubmit} loading={busy}>{busy ? t("loading") : t("login")}</Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setRecovery((value) => !value);
            setCode("");
            setError("");
          }}
        >
          {recovery ? t("useAuthenticatorCode") : t("useRecoveryCode")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>{t("cancel")}</Button>
      </Stack>
    </form>
  );
}
