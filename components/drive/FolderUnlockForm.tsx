"use client";

import { useState } from "react";
import { Button, Field, PasswordInput } from "@tiag0ss/tsui";
import type { NodeItem } from "@/components/drive/types";
import { unlockVaultFolder } from "@/lib/vaultActions";
import { useI18n } from "@/lib/i18n/provider";

export function FolderUnlockForm({
  node,
  onUnlocked,
  onCancel,
}: {
  node: NodeItem;
  onUnlocked: () => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"unlock" | "recover">("unlock");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function unlock() {
    setBusy(true);
    setStatus("");
    try {
      await unlockVaultFolder(node.id, password);
    } catch (error) {
      setBusy(false);
      const code = error instanceof Error ? error.message : "";
      setStatus(code === "too_many" ? t("tooMany") : code === "bad_password" ? t("wrongFolderPassword") : t("error"));
      return;
    }
    setBusy(false);
    await onUnlocked();
  }

  if (mode === "recover") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("folderRecoverImpossible")}</p>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => setMode("unlock")}>{t("cancel")}</Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void unlock();
      }}
    >
      <Field label={t("folderPassword")} htmlFor="folder-unlock-password">
        <PasswordInput
          id="folder-unlock-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="off"
          showLabel={t("showPassword")}
          hideLabel={t("hidePassword")}
        />
      </Field>
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      <button
        type="button"
        className="text-left text-sm text-muted-foreground hover:text-foreground"
        onClick={() => {
          setStatus("");
          setMode("recover");
        }}
      >
        {t("forgotFolderPassword")}
      </button>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>{t("cancel")}</Button>
        <Button type="submit" disabled={busy || !password}>{busy ? t("loading") : t("unlock")}</Button>
      </div>
    </form>
  );
}
