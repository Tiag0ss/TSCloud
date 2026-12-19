"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SharePeople } from "@/components/drive/SharePeople";
import type { NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function ShareForm({ node, onDone }: { node: NodeItem; onDone: () => void }) {
  const { t } = useI18n();
  const [permission, setPermission] = useState<"read" | "edit">("read");
  const [password, setPassword] = useState("");
  const [link, setLink] = useState("");

  return (
    <div className="flex max-h-[70vh] flex-col gap-3 overflow-y-auto">
      <p className="text-sm text-muted-foreground">{node.name}</p>
      <p className="text-sm font-medium">{t("shareLink")}</p>
      <div className="flex gap-2">
        <Button type="button" variant={permission === "read" ? "default" : "outline"} onClick={() => setPermission("read")}>{t("shareRead")}</Button>
        <Button type="button" variant={permission === "edit" ? "default" : "outline"} onClick={() => setPermission("edit")}>{t("shareEdit")}</Button>
      </div>
      <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("sharePassword")} autoComplete="off" />
      <Button type="button" onClick={async () => {
        const res = await fetch("/api/shares", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ nodeId: node.id, permission, password: password || undefined }),
        });
        const data = await res.json();
        if (res.ok) {
          setPassword("");
          setLink(`${window.location.origin}/s/${data.token}`);
        }
      }}>{t("share")}</Button>
      {link ? (
        <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(link); }}>{t("copyLink")}</Button>
      ) : null}
      {link ? <p className="break-all text-sm">{link}</p> : null}
      <SharePeople nodeId={node.id} folder={node.kind === "folder"} />
      <Button type="button" variant="ghost" onClick={onDone}>{t("cancel")}</Button>
    </div>
  );
}
