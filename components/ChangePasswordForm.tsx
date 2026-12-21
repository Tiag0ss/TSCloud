"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
        const res = await fetch("/api/auth", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "password", currentPassword, password }),
        });
        setBusy(false);
        if (!res.ok) {
          setStatus(res.status === 429 ? t("tooMany") : res.status === 401 ? t("wrongPassword") : t("error"));
          return;
        }
        onDone();
      }}
    >
      <Label htmlFor="current-password">{t("currentPassword")}</Label>
      <Input id="current-password" type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" />
      <Label htmlFor="new-password">{t("newPassword")}</Label>
      <Input id="new-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
      <Label htmlFor="confirm-password">{t("confirmPassword")}</Label>
      <Input id="confirm-password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      <div className={actionsEnd ? "flex justify-end" : undefined}>
        <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
      </div>
    </form>
  );
}
