"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/provider";

type Grant = { id: string; username: string; permission: "read" | "edit" };

export function SharePeople({ nodeId }: { nodeId: string; folder?: boolean }) {
  const { t } = useI18n();
  const [users, setUsers] = useState<string[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [username, setUsername] = useState("");
  const [permission, setPermission] = useState<"read" | "edit">("read");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  async function reload() {
    const [people, outgoing] = await Promise.all([
      fetch("/api/users").then((res) => res.json()),
      fetch(`/api/grants?nodeId=${encodeURIComponent(nodeId)}`).then((res) => res.json()),
    ]);
    setUsers(Array.isArray(people.users) ? people.users : []);
    setGrants(Array.isArray(outgoing.grants) ? outgoing.grants : []);
  }

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      fetch("/api/users").then((res) => res.json()),
      fetch(`/api/grants?nodeId=${encodeURIComponent(nodeId)}`).then((res) => res.json()),
    ]).then(([people, outgoing]) => {
      if (cancelled) return;
      setUsers(Array.isArray(people.users) ? people.users : []);
      setGrants(Array.isArray(outgoing.grants) ? outgoing.grants : []);
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [nodeId]);

  return (
    <div className="flex flex-col gap-3 border-t pt-3">
      <p className="text-sm font-medium">{t("shareWithUser")}</p>
      {users.length === 0 ? <p className="text-sm text-muted-foreground">{t("noUsers")}</p> : null}
      <Input
        list="share-users"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
        placeholder={t("shareUsername")}
        aria-label={t("shareUsername")}
      />
      <datalist id="share-users">
        {users.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="flex gap-2">
        <Button type="button" variant={permission === "read" ? "default" : "outline"} onClick={() => setPermission("read")}>
          {t("shareRead")}
        </Button>
        <Button type="button" variant={permission === "edit" ? "default" : "outline"} onClick={() => setPermission("edit")}>
          {t("shareEdit")}
        </Button>
      </div>
      <Button
        type="button"
        onClick={async () => {
          setError("");
          const res = await fetch("/api/grants", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ nodeId, username: username.trim(), permission }),
          });
          const data = await res.json();
          if (!res.ok) {
            setError(data.error === "missing" ? t("userMissing") : data.error === "self" ? t("cannotShareSelf") : t("error"));
            return;
          }
          setUsername("");
          await reload();
        }}
      >
        {t("share")}
      </Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <p className="text-sm font-medium">{t("granted")}</p>
      {!ready ? <p className="text-sm text-muted-foreground">{t("loading")}</p> : null}
      {ready && grants.length === 0 ? <p className="text-sm text-muted-foreground">{t("noGrants")}</p> : null}
      {grants.map((grant) => (
        <div key={grant.id} className="flex items-center justify-between gap-2 text-sm">
          <span>
            {grant.username} · {grant.permission === "edit" ? t("shareEdit") : t("shareRead")}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={async () => {
              await fetch(`/api/grants?id=${encodeURIComponent(grant.id)}`, { method: "DELETE" });
              await reload();
            }}
          >
            {t("revoke")}
          </Button>
        </div>
      ))}
    </div>
  );
}
