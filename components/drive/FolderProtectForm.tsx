"use client";

import { useState } from "react";
import { Button, Field, PasswordInput } from "@tiag0ss/tsui";
import type { NodeItem } from "@/components/drive/types";
import { protectVaultFolder, rekeyVaultFolder } from "@/lib/vaultActions";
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
    if (next !== null && next.length < 8) {
      setStatus(t("folderPasswordTooShort"));
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      if (changing) await rekeyVaultFolder(node.id, currentPassword, next);
      else if (next) await protectVaultFolder(node.id, next);
    } catch (error) {
      setBusy(false);
      const code = error instanceof Error ? error.message : "";
      setStatus(code === "bad_password" ? t("wrongFolderPassword") : t("error"));
      return;
    }
    setBusy(false);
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
        <Field label={t("currentFolderPassword")} htmlFor="folder-current-password">
          <PasswordInput
            id="folder-current-password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="off"
            showLabel={t("showPassword")}
            hideLabel={t("hidePassword")}
          />
        </Field>
      ) : null}
      <Field label={changing ? t("newFolderPassword") : t("folderPassword")} htmlFor="folder-new-password">
        <PasswordInput
          id="folder-new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="off"
          showLabel={t("showPassword")}
          hideLabel={t("hidePassword")}
        />
      </Field>
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>{t("cancel")}</Button>
        {changing ? (
          <Button
            type="button"
            variant="secondary"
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
