"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { NodeItem } from "@/components/drive/types";
import { postEncryptedAuth } from "@/lib/authCrypto";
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
  const [accountPassword, setAccountPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [totpOn, setTotpOn] = useState<boolean | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled) setTotpOn(Boolean(data.user?.totpEnabled));
      })
      .catch(() => {
        if (!cancelled) setTotpOn(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function unlock() {
    setBusy(true);
    setStatus("");
    let res: Response;
    try {
      res = await postEncryptedAuth(`/api/nodes/${node.id}`, { unlock: password }, { method: "PATCH" });
    } catch {
      setBusy(false);
      setStatus(t("secureLoginRequired"));
      return;
    }
    setBusy(false);
    if (!res.ok) {
      setStatus(res.status === 429 ? t("tooMany") : t("wrongFolderPassword"));
      return;
    }
    await onUnlocked();
  }

  async function recover(next: string | null) {
    setBusy(true);
    setStatus("");
    let res: Response;
    try {
      res = await postEncryptedAuth(
        `/api/nodes/${node.id}`,
        { password: next, accountPassword, totp },
        { method: "PATCH" },
      );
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
          : data.error === "needs_admin"
            ? t("folderRecoverNeedsAdmin")
            : data.error === "credentials"
              ? t("wrongPassword")
              : data.error === "totp"
                ? t("wrongTotp")
                : data.error === "short_password"
                  ? t("folderPasswordTooShort")
                  : t("error"),
      );
      return;
    }
    await onUnlocked();
  }

  if (mode === "recover") {
    if (totpOn === null) {
      return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
    }
    if (totpOn === false) {
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("folderRecoverNeedsAdmin")}</p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMode("unlock")}>{t("cancel")}</Button>
          </div>
        </div>
      );
    }
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void recover(newPassword || null);
        }}
      >
        <p className="text-sm text-muted-foreground">{t("folderRecoverLead")}</p>
        <Label htmlFor="folder-account-password">{t("currentPassword")}</Label>
        <Input
          id="folder-account-password"
          type="password"
          value={accountPassword}
          onChange={(e) => setAccountPassword(e.target.value)}
          autoComplete="current-password"
        />
        <Label htmlFor="folder-recover-totp">{t("twoFactorCode")}</Label>
        <Input
          id="folder-recover-totp"
          value={totp}
          onChange={(e) => setTotp(e.target.value)}
          autoComplete="one-time-code"
        />
        <Label htmlFor="folder-recover-new">{t("newFolderPassword")}</Label>
        <Input
          id="folder-recover-new"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="off"
          placeholder={t("folderRecoverOptionalNew")}
        />
        {status ? <p className="text-sm text-destructive">{status}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setMode("unlock")}>{t("cancel")}</Button>
          <Button type="button" variant="outline" disabled={busy || !accountPassword || !totp.trim()} onClick={() => void recover(null)}>
            {t("removePassword")}
          </Button>
          <Button type="submit" disabled={busy || !accountPassword || !totp.trim() || !newPassword}>
            {busy ? t("saving") : t("save")}
          </Button>
        </div>
      </form>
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
      <Label htmlFor="folder-unlock-password">{t("folderPassword")}</Label>
      <Input
        id="folder-unlock-password"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="off"
      />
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
        <Button type="button" variant="outline" onClick={onCancel}>{t("cancel")}</Button>
        <Button type="submit" disabled={busy || !password}>{busy ? t("loading") : t("unlock")}</Button>
      </div>
    </form>
  );
}
