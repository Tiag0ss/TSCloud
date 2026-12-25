"use client";

import { useState } from "react";
import { Button, Field, Modal, PasswordInput, TextBox } from "@tiag0ss/tsui";
import { useI18n } from "@/lib/i18n/provider";

export function AdminCreateUser({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"user" | "admin">("user");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Modal open={open} title={t("createUser")} closeLabel={t("close")} onClose={() => onOpenChange(false)}>
      <form
        className="flex flex-col gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setError("");
          const res = await fetch("/api/admin/users", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ username, email, password, role }),
          });
          const data = await res.json();
          setBusy(false);
          if (!res.ok) {
            setError(data.error === "taken" ? t("taken") : data.error === "email_taken" ? t("emailTaken") : t("invalidAccount"));
            return;
          }
          setUsername("");
          setEmail("");
          setPassword("");
          setRole("user");
          onOpenChange(false);
          await onCreated();
        }}
      >
        <Field label={t("username")} htmlFor="admin-username">
          <TextBox id="admin-username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
        </Field>
        <Field label={t("email")} htmlFor="admin-email">
          <TextBox id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        <Field label={t("password")} htmlFor="admin-password">
          <PasswordInput id="admin-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
        </Field>
        <div className="flex gap-2">
          <Button type="button" variant={role === "user" ? "primary" : "secondary"} onClick={() => setRole("user")}>
            {t("roleUser")}
          </Button>
          <Button type="button" variant={role === "admin" ? "primary" : "secondary"} onClick={() => setRole("admin")}>
            {t("roleAdmin")}
          </Button>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
          <Button type="submit" disabled={busy}>{busy ? t("loading") : t("create")}</Button>
        </div>
      </form>
    </Modal>
  );
}
