"use client";

import { useState } from "react";
import { Button, Field, Modal, PasswordInput, TextBox } from "@tiag0ss/tsui";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function ProfileAccountForm({
  username,
  email,
  onSaved,
}: {
  username: string;
  email: string;
  onSaved: (email: string) => void;
}) {
  const { t } = useI18n();
  const [nextEmail, setNextEmail] = useState(email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [status, setStatus] = useState("");
  const [dialogStatus, setDialogStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const dirty = nextEmail.trim() !== email;

  async function saveEmail() {
    setBusy(true);
    setDialogStatus("");
    let res: Response;
    try {
      res = await postEncryptedAuth("/api/auth", { action: "email", email: nextEmail, currentPassword });
    } catch {
      setBusy(false);
      setDialogStatus(t("secureLoginRequired"));
      return;
    }
    const data = await res.json();
    setBusy(false);
    if (!res.ok) {
      setDialogStatus(
        res.status === 429 ? t("tooMany")
          : data.error === "email_taken" ? t("emailTaken")
            : data.error === "credentials" ? t("wrongPassword")
              : t("invalidAccount"),
      );
      return;
    }
    const saved = typeof data.user?.email === "string" ? data.user.email : nextEmail;
    setNextEmail(saved);
    setCurrentPassword("");
    setConfirmOpen(false);
    setStatus(t("profileSaved"));
    onSaved(saved);
  }

  return (
    <>
      <form
        className="flex flex-col gap-4 rounded-2xl border bg-card p-5"
        onSubmit={(event) => {
          event.preventDefault();
          setStatus("");
          setDialogStatus("");
          setCurrentPassword("");
          setConfirmOpen(true);
        }}
      >
        <div>
          <h2 className="font-medium">{t("profileIdentity")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("profileEmailLead")}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("username")} htmlFor="profile-username">
            <TextBox id="profile-username" value={username} readOnly disabled />
          </Field>
          <Field label={t("email")} htmlFor="profile-email">
            <TextBox id="profile-email" type="email" value={nextEmail} onChange={(e) => setNextEmail(e.target.value)} autoComplete="email" />
          </Field>
        </div>
        {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}
        <div className="flex justify-end">
          <Button type="submit" disabled={!dirty}>{t("save")}</Button>
        </div>
      </form>
      <Modal
        open={confirmOpen}
        title={t("profileConfirmEmail")}
        closeLabel={t("close")}
        onClose={() => { setConfirmOpen(false); setCurrentPassword(""); }}
      >
        <p className="mb-3 text-sm text-muted-foreground">{t("profileConfirmEmailLead")}</p>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void saveEmail();
          }}
        >
          <Field label={t("currentPassword")} htmlFor="profile-email-password">
            <PasswordInput id="profile-email-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
          </Field>
          {dialogStatus ? <p className="text-sm text-destructive">{dialogStatus}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setConfirmOpen(false)}>{t("cancel")}</Button>
            <Button type="submit" disabled={busy || !currentPassword}>{busy ? t("saving") : t("save")}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
