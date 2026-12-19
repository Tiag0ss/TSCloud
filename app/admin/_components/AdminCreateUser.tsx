"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("createUser")}</DialogTitle>
        </DialogHeader>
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
          <Label htmlFor="admin-username">{t("username")}</Label>
          <Input id="admin-username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
          <Label htmlFor="admin-email">{t("email")}</Label>
          <Input id="admin-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
          <Label htmlFor="admin-password">{t("password")}</Label>
          <Input id="admin-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          <div className="flex gap-2">
            <Button type="button" variant={role === "user" ? "default" : "outline"} onClick={() => setRole("user")}>
              {t("roleUser")}
            </Button>
            <Button type="button" variant={role === "admin" ? "default" : "outline"} onClick={() => setRole("admin")}>
              {t("roleAdmin")}
            </Button>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t("cancel")}</Button>
            <Button type="submit" disabled={busy}>{busy ? t("loading") : t("create")}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
