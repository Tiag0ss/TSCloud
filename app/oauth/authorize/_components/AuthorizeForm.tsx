"use client";

import { useEffect, useState } from "react";
import { AuthScreen } from "@/components/AuthScreen";
import { BrandLogo } from "@/components/BrandLogo";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/provider";

export function AuthorizeForm() {
  const { t } = useI18n();
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [clientName, setClientName] = useState("");
  const [scope, setScope] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const auth = await fetch("/api/auth").then((res) => res.json());
    setRegistrationOpen(auth.registrationOpen === true);
    if (!auth.user) {
      setSignedIn(false);
      setReady(true);
      return;
    }
    setSignedIn(true);
    const res = await fetch(`/api/oauth/authorize${window.location.search}`);
    const data = await res.json();
    if (!res.ok) {
      setStatus(t("oauthInvalid"));
      setReady(true);
      return;
    }
    setClientName(data.client?.name ?? "");
    setScope(typeof data.scope === "string" ? data.scope : "");
    setStatus("");
    setReady(true);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const auth = await fetch("/api/auth").then((res) => res.json());
      if (cancelled) return;
      setRegistrationOpen(auth.registrationOpen === true);
      if (!auth.user) {
        setSignedIn(false);
        setReady(true);
        return;
      }
      setSignedIn(true);
      const res = await fetch(`/api/oauth/authorize${window.location.search}`);
      const data = await res.json();
      if (cancelled) return;
      if (!res.ok) {
        setStatus(t("oauthInvalid"));
        setReady(true);
        return;
      }
      setClientName(data.client?.name ?? "");
      setScope(typeof data.scope === "string" ? data.scope : "");
      setStatus("");
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  async function decide(approve: boolean) {
    const params = new URLSearchParams(window.location.search);
    setBusy(true);
    const res = await fetch("/api/oauth/authorize", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        clientId: params.get("client_id"),
        redirectUri: params.get("redirect_uri"),
        state: params.get("state") ?? "",
        scope: params.get("scope"),
        codeChallenge: params.get("code_challenge"),
        codeChallengeMethod: params.get("code_challenge_method"),
        approve,
      }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok || typeof data.redirect !== "string") {
      setStatus(t("oauthInvalid"));
      return;
    }
    window.location.href = data.redirect;
  }

  if (!ready) return <p className="flex min-h-screen items-center justify-center text-muted-foreground">{t("loading")}</p>;
  if (!signedIn) return <AuthScreen registrationOpen={registrationOpen} onReady={() => void load()} />;

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col justify-center gap-4 px-4">
      <BrandLogo size={28} />
      <h1 className="text-lg font-semibold">{t("authorizeTitle")}</h1>
      {status ? <p className="text-sm text-destructive">{status}</p> : (
        <>
          <p className="text-sm text-muted-foreground">{t("authorizeLead")}</p>
          <p className="font-medium">{clientName}</p>
          <ul className="list-disc pl-5 text-sm text-muted-foreground">
            {scope.split(/\s+/).filter(Boolean).map((item) => (
              <li key={item}>{item === "files.write" ? t("scopeFilesWrite") : t("scopeFilesRead")}</li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void decide(false)}>{t("denyAccess")}</Button>
            <Button disabled={busy} onClick={() => void decide(true)}>{t("allowAccess")}</Button>
          </div>
        </>
      )}
    </div>
  );
}
