"use client";

import { useState } from "react";
import { Button, Field, Modal, PasswordInput, TextBox } from "@tiag0ss/tsui";
import { useI18n } from "@/lib/i18n/provider";
import type { AdminUserRow } from "@/app/admin/_components/AdminUsersTable";

export function AdminResetPassword({
  user,
  onClose,
  onSaved,
}: {
  user: AdminUserRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Modal open={user !== null} title={t("resetPassword")} closeLabel={t("close")} onClose={onClose}>
      {user ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{user.username}</p>
          <Field label={t("email")} htmlFor="reset-email">
            <TextBox id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              setNotice("");
              const res = await fetch(`/api/admin/users/${user.id}`, {
                method: "PATCH",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ email }),
              });
              const data = await res.json();
              setBusy(false);
              if (!res.ok) {
                setError(data.error === "email_taken" ? t("emailTaken") : t("invalidAccount"));
                return;
              }
              setNotice(t("settingsSaved"));
              await onSaved();
            }}
          >
            {t("saveEmail")}
          </Button>
          <Field label={t("newPassword")} htmlFor="reset-password">
            <PasswordInput id="reset-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
          </Field>
          <Field label={t("confirmPassword")} htmlFor="reset-confirm">
            <PasswordInput id="reset-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
          </Field>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>{t("cancel")}</Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                setNotice("");
                const res = await fetch(`/api/admin/users/${user.id}/reset`, { method: "POST" });
                const data = await res.json();
                setBusy(false);
                if (!res.ok) {
                  setError(data.error === "smtp_missing" || data.error === "smtp_failed" ? t("smtpMissing") : data.error === "no_email" ? t("emailMissing") : t("error"));
                  return;
                }
                setNotice(t("resetSent"));
              }}
            >
              {t("sendReset")}
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (password !== confirm) {
                  setError(t("passwordsDoNotMatch"));
                  return;
                }
                setBusy(true);
                setError("");
                setNotice("");
                const res = await fetch(`/api/admin/users/${user.id}`, {
                  method: "PATCH",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ password }),
                });
                setBusy(false);
                if (!res.ok) {
                  setError(t("invalidAccount"));
                  return;
                }
                setPassword("");
                setConfirm("");
                setNotice(t("passwordUpdated"));
              }}
            >
              {t("setPassword")}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
