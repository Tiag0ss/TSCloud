"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

  return (
    <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto">
      <p className="text-sm text-muted-foreground">{node.name}</p>
      <p className="text-sm font-medium">{t("shareLink")}</p>
      <div className="flex gap-2">
        <Button type="button" variant={permission === "read" ? "default" : "outline"} onClick={() => setPermission("read")}>{t("shareRead")}</Button>
        <Button type="button" variant={permission === "edit" ? "default" : "outline"} onClick={() => setPermission("edit")}>{t("shareEdit")}</Button>
      </div>
      <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("sharePassword")} autoComplete="off" />
      <label className="flex flex-col gap-1 text-sm">
        {t("shareExpires")}
        <select
          className="h-8 rounded-lg border bg-background px-2"
          value={expiresDays}
          onChange={(e) => setExpiresDays(Number(e.target.value))}
        >
          <option value={0}>{t("shareExpiresNever")}</option>
          {[1, 7, 30, 90].map((days) => (
            <option key={days} value={days}>{t("shareExpiresDays").replace("{days}", String(days))}</option>
          ))}
          {expiresDays > 0 && ![1, 7, 30, 90].includes(expiresDays) ? (
            <option value={expiresDays}>{t("shareExpiresDays").replace("{days}", String(expiresDays))}</option>
          ) : null}
        </select>
      </label>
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
        <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(link); }}>{t("copyLink")}</Button>
      ) : null}
      {link ? <p className="break-all text-sm">{link}</p> : null}
      <SharePeople nodeId={node.id} folder={node.kind === "folder"} />
      <Button type="button" variant="ghost" onClick={onDone}>{t("cancel")}</Button>
    </div>
  );
}
