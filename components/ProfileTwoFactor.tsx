"use client";

import { useState } from "react";
import { RecoveryCodesPanel } from "@/components/RecoveryCodesPanel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { postEncryptedAuth } from "@/lib/authCrypto";
import { useI18n } from "@/lib/i18n/provider";

type Setup = { secret: string; qrSvg: string | null };

export function ProfileTwoFactor({
  enabled,
  onChanged,
  required = false,
  lockDisable = false,
}: {
  enabled: boolean;
  onChanged: (enabled: boolean) => void;
  required?: boolean;
  lockDisable?: boolean;
}) {
  const { t } = useI18n();
  const [setupOpen, setSetupOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  function resetDialog() {
    setPassword("");
    setCode("");
    setSetup(null);
    setRecovery(null);
    setStatus("");
    setCopied(false);
  }

  function closeUnlessRecovery(open: boolean, setOpen: (open: boolean) => void) {
    if (!open && recovery) return;
    setOpen(open);
    if (!open) resetDialog();
  }

  return (
    <section className="rounded-2xl border bg-card p-5">
      <h2 className="font-medium">{t("twoFactor")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{required ? t("totpSetupRequiredLead") : t("twoFactorLead")}</p>
      <p className="mt-3 text-sm">{enabled ? t("twoFactorOn") : t("twoFactorOff")}</p>
      {enabled && lockDisable ? <p className="mt-2 text-sm text-muted-foreground">{t("totpRequiredPolicy")}</p> : null}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {enabled ? (
          <>
            <Button variant="outline" onClick={() => { resetDialog(); setRecoveryOpen(true); }}>{t("regenerateRecoveryCodes")}</Button>
            {lockDisable ? null : (
              <Button variant="outline" onClick={() => { resetDialog(); setDisableOpen(true); }}>{t("disableTwoFactor")}</Button>
            )}
          </>
        ) : (
          <Button onClick={() => { resetDialog(); setSetupOpen(true); }}>{t("enableTwoFactor")}</Button>
        )}
      </div>
      <Dialog open={setupOpen} onOpenChange={(open) => closeUnlessRecovery(open, setSetupOpen)}>
        <DialogContent showCloseButton={!recovery}>
          <DialogHeader>
            <DialogTitle>{recovery ? t("recoveryCodes") : t("twoFactor")}</DialogTitle>
            <DialogDescription>{recovery ? t("recoveryCodesLead") : setup ? t("twoFactorScan") : t("twoFactorLead")}</DialogDescription>
          </DialogHeader>
          {recovery ? (
            <RecoveryCodesPanel
              codes={recovery}
              copied={copied}
              onCopied={() => setCopied(true)}
              onDone={() => { setSetupOpen(false); resetDialog(); onChanged(true); }}
            />
          ) : setup ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setStatus("");
                let res: Response;
                try {
                  res = await postEncryptedAuth("/api/auth/totp", { action: "enable", code });
                } catch {
                  setBusy(false);
                  setStatus(t("secureLoginRequired"));
                  return;
                }
                const data = await res.json();
                setBusy(false);
                if (!res.ok) {
                  setStatus(res.status === 429 ? t("tooMany") : data.error === "totp" ? t("wrongTotp") : t("error"));
                  return;
                }
                setRecovery(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
              }}
            >
              {setup.qrSvg ? (
                // QR is generated on the server as SVG for this setup session.
                <img alt={t("twoFactor")} className="mx-auto h-44 w-44 rounded-lg border bg-white p-2" src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`} />
              ) : null}
              <Label htmlFor="totp-secret">{t("twoFactorSecret")}</Label>
              <Input id="totp-secret" value={setup.secret} readOnly />
              <p className="text-sm text-muted-foreground">{t("twoFactorConfirm")}</p>
              <Label htmlFor="totp-enable-code">{t("twoFactorCode")}</Label>
              <Input id="totp-enable-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
              {status ? <p className="text-sm text-destructive">{status}</p> : null}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setSetupOpen(false)}>{t("cancel")}</Button>
                <Button type="submit" disabled={busy || !code.trim()}>{busy ? t("saving") : t("save")}</Button>
              </div>
            </form>
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setStatus("");
                let res: Response;
                try {
                  res = await postEncryptedAuth("/api/auth/totp", { action: "setup", currentPassword: password });
                } catch {
                  setBusy(false);
                  setStatus(t("secureLoginRequired"));
                  return;
                }
                const data = await res.json();
                setBusy(false);
                if (!res.ok) {
                  setStatus(res.status === 429 ? t("tooMany") : data.error === "credentials" ? t("wrongPassword") : t("error"));
                  return;
                }
                setSetup({ secret: data.secret, qrSvg: typeof data.qrSvg === "string" ? data.qrSvg : null });
                setPassword("");
              }}
            >
              <Label htmlFor="totp-setup-password">{t("currentPassword")}</Label>
              <Input id="totp-setup-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              {status ? <p className="text-sm text-destructive">{status}</p> : null}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setSetupOpen(false)}>{t("cancel")}</Button>
                <Button type="submit" disabled={busy || !password}>{busy ? t("saving") : t("enableTwoFactor")}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={recoveryOpen} onOpenChange={(open) => closeUnlessRecovery(open, setRecoveryOpen)}>
        <DialogContent showCloseButton={!recovery}>
          <DialogHeader>
            <DialogTitle>{t("recoveryCodes")}</DialogTitle>
            <DialogDescription>{recovery ? t("recoveryCodesLead") : t("regenerateRecoveryCodesLead")}</DialogDescription>
          </DialogHeader>
          {recovery ? (
            <RecoveryCodesPanel
              codes={recovery}
              copied={copied}
              onCopied={() => setCopied(true)}
              onDone={() => { setRecoveryOpen(false); resetDialog(); }}
            />
          ) : (
            <form
              className="flex flex-col gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                setBusy(true);
                setStatus("");
                let res: Response;
                try {
                  res = await postEncryptedAuth("/api/auth/totp", { action: "recovery", currentPassword: password, code });
                } catch {
                  setBusy(false);
                  setStatus(t("secureLoginRequired"));
                  return;
                }
                const data = await res.json();
                setBusy(false);
                if (!res.ok) {
                  setStatus(res.status === 429 ? t("tooMany") : data.error === "credentials" ? t("wrongPassword") : data.error === "totp" ? t("wrongTotp") : t("error"));
                  return;
                }
                setRecovery(Array.isArray(data.recoveryCodes) ? data.recoveryCodes : []);
                setPassword("");
                setCode("");
              }}
            >
              <Label htmlFor="totp-recovery-password">{t("currentPassword")}</Label>
              <Input id="totp-recovery-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
              <Label htmlFor="totp-recovery-code">{t("twoFactorCode")}</Label>
              <Input id="totp-recovery-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
              {status ? <p className="text-sm text-destructive">{status}</p> : null}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => { setRecoveryOpen(false); resetDialog(); }}>{t("cancel")}</Button>
                <Button type="submit" disabled={busy || !password || !code.trim()}>{busy ? t("saving") : t("regenerateRecoveryCodes")}</Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={disableOpen} onOpenChange={(open) => { setDisableOpen(open); if (!open) resetDialog(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("disableTwoFactor")}</DialogTitle>
            <DialogDescription>{t("totpLead")}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              setBusy(true);
              setStatus("");
              let res: Response;
              try {
                res = await postEncryptedAuth("/api/auth/totp", { action: "disable", currentPassword: password, code });
              } catch {
                setBusy(false);
                setStatus(t("secureLoginRequired"));
                return;
              }
              const data = await res.json();
              setBusy(false);
              if (!res.ok) {
                setStatus(res.status === 429 ? t("tooMany") : data.error === "totp_required_policy" ? t("totpRequiredPolicy") : data.error === "credentials" ? t("wrongPassword") : data.error === "totp" ? t("wrongTotp") : t("error"));
                return;
              }
              setDisableOpen(false);
              onChanged(false);
            }}
          >
            <Label htmlFor="totp-disable-password">{t("currentPassword")}</Label>
            <Input id="totp-disable-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            <Label htmlFor="totp-disable-code">{t("twoFactorCode")}</Label>
            <Input id="totp-disable-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
            {status ? <p className="text-sm text-destructive">{status}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setDisableOpen(false)}>{t("cancel")}</Button>
              <Button type="submit" disabled={busy || !password || !code.trim()}>{busy ? t("saving") : t("disableTwoFactor")}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
