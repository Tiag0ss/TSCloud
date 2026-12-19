"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    <Dialog open={user !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("resetPassword")}</DialogTitle>
        </DialogHeader>
        {user ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{user.username}</p>
            <Label htmlFor="reset-email">{t("email")}</Label>
            <Input id="reset-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button
              type="button"
              variant="outline"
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
            <Label htmlFor="reset-password">{t("newPassword")}</Label>
            <Input id="reset-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
            <Label htmlFor="reset-confirm">{t("confirmPassword")}</Label>
            <Input id="reset-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>{t("cancel")}</Button>
              <Button
                type="button"
                variant="outline"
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
      </DialogContent>
    </Dialog>
  );
}
