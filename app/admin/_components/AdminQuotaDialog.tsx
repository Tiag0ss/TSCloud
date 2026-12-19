"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AdminUserRow } from "@/app/admin/_components/AdminUsersTable";
import { useI18n } from "@/lib/i18n/provider";

function quotaGb(user: AdminUserRow | null) {
  if (!user || user.quotaBytes === null) return "";
  return String(user.quotaBytes / (1024 * 1024 * 1024));
}

export function AdminQuotaDialog({
  user,
  onClose,
  onSaved,
}: {
  user: AdminUserRow | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useI18n();
  const [value, setValue] = useState(() => quotaGb(user));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Dialog open={user !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("setQuota")}</DialogTitle>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!user) return;
            const trimmed = value.trim();
            const quotaBytes = trimmed === "" ? null : Math.round(Number(trimmed) * 1024 * 1024 * 1024);
            if (quotaBytes !== null && (!Number.isFinite(quotaBytes) || quotaBytes < 0)) {
              setError(t("error"));
              return;
            }
            setBusy(true);
            const res = await fetch(`/api/admin/users/${user.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ quotaBytes }),
            });
            setBusy(false);
            if (!res.ok) {
              setError(t("error"));
              return;
            }
            onClose();
            await onSaved();
          }}
        >
          <p className="text-sm text-muted-foreground">{user?.username}</p>
          <Label htmlFor="user-quota">{t("quotaGb")}</Label>
          <Input id="user-quota" value={value} onChange={(event) => setValue(event.target.value)} placeholder={t("quotaUnlimited")} />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
