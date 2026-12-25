"use client";

import { useEffect, useState } from "react";
import { Button, Field, PasswordInput, SearchableSelect } from "@tiag0ss/tsui";
import { SharePeople } from "@/components/drive/SharePeople";
import type { NodeItem } from "@/components/drive/types";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

export function ShareForm({ node, onDone }: { node: NodeItem; onDone: () => void }) {
  const { t } = useI18n();
  const [permission, setPermission] = useState<"read" | "edit">("read");
  const [password, setPassword] = useState("");
  const [expiresDays, setExpiresDays] = useState(0);
  const [link, setLink] = useState("");
  const [error, setError] = useState("");
  const blocked = Boolean(node.protected || node.sealed || node.inVault);

  useEffect(() => {
    if (blocked) return;
    let cancelled = false;
    void fetch(`/api/shares?nodeId=${encodeURIComponent(node.id)}`)
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && typeof data.defaultExpiresDays === "number") setExpiresDays(data.defaultExpiresDays);
      })
      .catch(() => {
        if (!cancelled) setExpiresDays(0);
      });
    return () => {
      cancelled = true;
    };
  }, [blocked, node.id]);

  if (blocked) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("vaultShareBlocked")}</p>
        <Button type="button" variant="ghost" onClick={onDone}>{t("cancel")}</Button>
      </div>
    );
  }

  const expiryOptions = [
    { value: 0, label: t("shareExpiresNever") },
    ...[1, 7, 30, 90].map((days) => ({ value: days, label: t("shareExpiresDays").replace("{days}", String(days)) })),
  ];
  if (expiresDays > 0 && ![1, 7, 30, 90].includes(expiresDays)) {
    expiryOptions.push({ value: expiresDays, label: t("shareExpiresDays").replace("{days}", String(expiresDays)) });
  }

  return (
    <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto">
      <p className="text-sm text-muted-foreground">{node.name}</p>
      <p className="text-sm font-medium">{t("shareLink")}</p>
      <div className="flex gap-2">
        <Button type="button" variant={permission === "read" ? "primary" : "secondary"} onClick={() => setPermission("read")}>{t("shareRead")}</Button>
        <Button type="button" variant={permission === "edit" ? "primary" : "secondary"} onClick={() => setPermission("edit")}>{t("shareEdit")}</Button>
      </div>
      <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("sharePassword")} autoComplete="off" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
      <Field label={t("shareExpires")}>
        <SearchableSelect
          value={expiresDays}
          onChange={(value) => setExpiresDays(typeof value === "number" ? value : 0)}
          options={expiryOptions}
        />
      </Field>
      <Button type="button" onClick={async () => {
        setError("");
        const payload = { nodeId: node.id, permission, password: password || undefined, expiresDays };
        let res: Response;
        try {
          res = password
            ? await postEncryptedAuth("/api/shares", payload)
            : await fetch("/api/shares", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(payload),
              });
        } catch {
          setError(t("secureLoginRequired"));
          return;
        }
        const data = await res.json();
        if (!res.ok) {
          setError(data.error === "short_password" ? t("sharePasswordTooShort") : data.error === "vault_share" ? t("vaultShareBlocked") : t("error"));
          return;
        }
        setPassword("");
        setLink(`${window.location.origin}/s/${data.token}`);
      }}>{t("share")}</Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {link ? (
        <Button type="button" variant="secondary" onClick={async () => { await navigator.clipboard.writeText(link); }}>{t("copyLink")}</Button>
      ) : null}
      {link ? <p className="break-all text-sm">{link}</p> : null}
      <SharePeople nodeId={node.id} folder={node.kind === "folder"} />
      <Button type="button" variant="ghost" onClick={onDone}>{t("cancel")}</Button>
    </div>
  );
}
