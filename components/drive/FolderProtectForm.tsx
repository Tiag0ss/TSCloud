"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NodeItem } from "@/components/drive/types";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function FolderProtectForm({
  node,
  onDone,
  onCancel,
}: {
  node: NodeItem;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const changing = Boolean(node.protected);

  async function submit(next: string | null) {
    setBusy(true);
    setStatus("");
    const body: { password: string | null; currentPassword?: string } = { password: next };
    if (changing) body.currentPassword = currentPassword;
    let res: Response;
    try {
      res = await postEncryptedAuth(`/api/nodes/${node.id}`, body, { method: "PATCH" });
    } catch {
      setBusy(false);
      setStatus(t("secureLoginRequired"));
      return;
    }
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setStatus(
        res.status === 429
          ? t("tooMany")
          : data.error === "bad_password"
            ? t("wrongFolderPassword")
            : data.error === "short_password"
              ? t("folderPasswordTooShort")
              : data.error === "current_required"
                ? t("currentFolderPasswordNeeded")
                : t("error"),
      );
      return;
    }
    await onDone();
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(password);
      }}
    >
      <p className="text-sm text-muted-foreground">{changing ? t("changeFolderPasswordLead") : t("protectLead")}</p>
      {changing ? (
        <>
          <Label htmlFor="folder-current-password">{t("currentFolderPassword")}</Label>
          <Input
            id="folder-current-password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="off"
          />
        </>
      ) : null}
      <Label htmlFor="folder-new-password">{changing ? t("newFolderPassword") : t("folderPassword")}</Label>
      <Input
        id="folder-new-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="off"
      />
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>{t("cancel")}</Button>
        {changing ? (
          <Button
            type="button"
            variant="outline"
            disabled={busy || !currentPassword}
            onClick={() => void submit(null)}
          >
            {t("removePassword")}
          </Button>
        ) : null}
        <Button type="submit" disabled={busy || !password || (changing && !currentPassword)}>
          {busy ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
