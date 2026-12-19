"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/provider";

type ClientRow = { id: string; name: string; redirectUris: string[]; createdAt: string };
type CreatedClient = ClientRow & { secret: string };

export function DeveloperApps() {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [name, setName] = useState("");
  const [redirect, setRedirect] = useState("");
  const [created, setCreated] = useState<CreatedClient | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const auth = await fetch("/api/auth").then((res) => res.json());
    if (!auth.user) {
      setSignedIn(false);
      setReady(true);
      return;
    }
    setSignedIn(true);
    setRedirect((current) => current || `${window.location.origin}/swagger/oauth2-redirect.html`);
    const res = await fetch("/api/oauth/clients");
    const data = await res.json();
    setClients(Array.isArray(data.clients) ? data.clients : []);
    setReady(true);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const auth = await fetch("/api/auth").then((res) => res.json());
      if (cancelled) return;
      if (!auth.user) {
        setSignedIn(false);
        setReady(true);
        return;
      }
      setSignedIn(true);
      setRedirect((current) => current || `${window.location.origin}/swagger/oauth2-redirect.html`);
      const res = await fetch("/api/oauth/clients");
      const data = await res.json();
      if (cancelled) return;
      setClients(Array.isArray(data.clients) ? data.clients : []);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) return <p className="flex min-h-screen items-center justify-center text-muted-foreground">{t("loading")}</p>;
  if (!signedIn) return <AuthScreen onReady={() => void load()} />;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-3xl flex-col gap-6 px-4 py-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <BrandLogo size={28} />
          <h1 className="mt-2 text-lg font-semibold">{t("developers")}</h1>
          <p className="text-sm text-muted-foreground">{t("developersLead")}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/docs" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm">{t("apiDocs")}</Link>
          <Link href="/" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm">{t("root")}</Link>
        </div>
      </div>
      <form
        className="flex flex-col gap-3 rounded-2xl border bg-card p-4"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setStatus("");
          const res = await fetch("/api/oauth/clients", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ name, redirectUris: redirect.split("\n").map((item) => item.trim()).filter(Boolean) }),
          });
          const data = await res.json();
          setBusy(false);
          if (!res.ok) {
            setStatus(t("error"));
            return;
          }
          setCreated({ ...data.client, redirectUris: data.client.redirectUris, createdAt: new Date().toISOString() });
          setName("");
          await load();
        }}
      >
        <h2 className="font-medium">{t("createApp")}</h2>
        <Label htmlFor="app-name">{t("oauthAppName")}</Label>
        <Input id="app-name" value={name} onChange={(event) => setName(event.target.value)} />
        <Label htmlFor="app-redirect">{t("redirectUris")}</Label>
        <textarea
          id="app-redirect"
          className="min-h-20 rounded-lg border bg-transparent px-2.5 py-2 text-sm"
          value={redirect}
          onChange={(event) => setRedirect(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">{t("redirectUrisHint")}</p>
        {status ? <p className="text-sm text-destructive">{status}</p> : null}
        <Button type="submit" disabled={busy}>{busy ? t("saving") : t("create")}</Button>
      </form>
      {created ? (
        <div className="rounded-2xl border bg-card p-4 text-sm">
          <p className="font-medium">{t("clientSecretOnce")}</p>
          <p className="mt-2"><span className="text-muted-foreground">{t("clientId")}: </span>{created.id}</p>
          <p className="mt-1 break-all"><span className="text-muted-foreground">{t("clientSecret")}: </span>{created.secret}</p>
        </div>
      ) : null}
      <section className="rounded-2xl border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-medium">{t("oauthApps")}</h2>
        {clients.length === 0 ? <p className="px-4 py-3 text-sm text-muted-foreground">{t("noApps")}</p> : null}
        <ul>
          {clients.map((client) => (
            <li key={client.id} className="flex items-start justify-between gap-3 border-b px-4 py-3 last:border-0">
              <div className="min-w-0">
                <p className="font-medium">{client.name}</p>
                <p className="truncate text-xs text-muted-foreground">{client.id}</p>
                <p className="text-xs text-muted-foreground">{client.redirectUris.join(", ")}</p>
              </div>
              <Button
                size="sm"
                variant="destructive"
                onClick={async () => {
                  await fetch(`/api/oauth/clients/${client.id}`, { method: "DELETE" });
                  if (created?.id === client.id) setCreated(null);
                  await load();
                }}
              >
                {t("delete")}
              </Button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
