"use client";

import { useState } from "react";
import { Button, Field, PasswordInput } from "@tiag0ss/tsui";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function ChangePasswordForm({ onDone, actionsEnd = false }: { onDone: () => void; actionsEnd?: boolean }) {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        if (password !== confirm) {
          setStatus(t("passwordsDoNotMatch"));
          return;
        }
        if (password.length < 8) {
          setStatus(t("passwordTooShort"));
          return;
        }
        setBusy(true);
        setStatus("");
        let res: Response;
        try {
          res = await postEncryptedAuth("/api/auth", { action: "password", currentPassword, password });
        } catch {
          setBusy(false);
          setStatus(t("secureLoginRequired"));
          return;
        }
        setBusy(false);
        if (!res.ok) {
          setStatus(res.status === 429 ? t("tooMany") : res.status === 401 ? t("wrongPassword") : t("error"));
          return;
        }
        onDone();
      }}
    >
      <Field label={t("currentPassword")} htmlFor="current-password">
        <PasswordInput id="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
      </Field>
      <Field label={t("newPassword")} htmlFor="new-password">
        <PasswordInput id="new-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
      </Field>
      <Field label={t("confirmPassword")} htmlFor="confirm-password">
        <PasswordInput id="confirm-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
      </Field>
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      <div className={actionsEnd ? "flex justify-end" : undefined}>
        <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
      </div>
    </form>
  );
}
