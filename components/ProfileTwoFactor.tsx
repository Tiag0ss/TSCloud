"use client";

import { useState } from "react";
import Image from "next/image";
import { Button, Field, Modal, PasswordInput, TextBox } from "@tiag0ss/tsui";
import { RecoveryCodesPanel } from "@/components/RecoveryCodesPanel";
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

  function closeUnlessRecovery(setOpen: (open: boolean) => void) {
    if (recovery) return;
    setOpen(false);
    resetDialog();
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
            <Button variant="secondary" onClick={() => { resetDialog(); setRecoveryOpen(true); }}>{t("regenerateRecoveryCodes")}</Button>
            {lockDisable ? null : (
              <Button variant="secondary" onClick={() => { resetDialog(); setDisableOpen(true); }}>{t("disableTwoFactor")}</Button>
            )}
          </>
        ) : (
          <Button onClick={() => { resetDialog(); setSetupOpen(true); }}>{t("enableTwoFactor")}</Button>
        )}
      </div>
      <Modal
        open={setupOpen}
        title={recovery ? t("recoveryCodes") : t("twoFactor")}
        closeLabel={t("close")}
        onClose={() => closeUnlessRecovery(setSetupOpen)}
      >
        <p className="mb-3 text-sm text-muted-foreground">{recovery ? t("recoveryCodesLead") : setup ? t("twoFactorScan") : t("twoFactorLead")}</p>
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
              <Image alt={t("twoFactor")} width={176} height={176} unoptimized className="mx-auto h-44 w-44 rounded-lg border bg-white p-2" src={`data:image/svg+xml;utf8,${encodeURIComponent(setup.qrSvg)}`} />
            ) : null}
            <Field label={t("twoFactorSecret")} htmlFor="totp-secret">
              <TextBox id="totp-secret" value={setup.secret} readOnly />
            </Field>
            <p className="text-sm text-muted-foreground">{t("twoFactorConfirm")}</p>
            <Field label={t("twoFactorCode")} htmlFor="totp-enable-code">
              <TextBox id="totp-enable-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
            </Field>
            {status ? <p className="text-sm text-destructive">{status}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setSetupOpen(false)}>{t("cancel")}</Button>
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
            <Field label={t("currentPassword")} htmlFor="totp-setup-password">
              <PasswordInput id="totp-setup-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
            </Field>
            {status ? <p className="text-sm text-destructive">{status}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setSetupOpen(false)}>{t("cancel")}</Button>
              <Button type="submit" disabled={busy || !password}>{busy ? t("saving") : t("enableTwoFactor")}</Button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={recoveryOpen}
        title={t("recoveryCodes")}
        closeLabel={t("close")}
        onClose={() => closeUnlessRecovery(setRecoveryOpen)}
      >
        <p className="mb-3 text-sm text-muted-foreground">{recovery ? t("recoveryCodesLead") : t("regenerateRecoveryCodesLead")}</p>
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
            <Field label={t("currentPassword")} htmlFor="totp-recovery-password">
              <PasswordInput id="totp-recovery-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
            </Field>
            <Field label={t("twoFactorCode")} htmlFor="totp-recovery-code">
              <TextBox id="totp-recovery-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
            </Field>
            {status ? <p className="text-sm text-destructive">{status}</p> : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => { setRecoveryOpen(false); resetDialog(); }}>{t("cancel")}</Button>
              <Button type="submit" disabled={busy || !password || !code.trim()}>{busy ? t("saving") : t("regenerateRecoveryCodes")}</Button>
            </div>
          </form>
        )}
      </Modal>
      <Modal
        open={disableOpen}
        title={t("disableTwoFactor")}
        closeLabel={t("close")}
        onClose={() => { setDisableOpen(false); resetDialog(); }}
      >
        <p className="mb-3 text-sm text-muted-foreground">{t("totpLead")}</p>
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
          <Field label={t("currentPassword")} htmlFor="totp-disable-password">
            <PasswordInput id="totp-disable-password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
          </Field>
          <Field label={t("twoFactorCode")} htmlFor="totp-disable-code">
            <TextBox id="totp-disable-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" />
          </Field>
          {status ? <p className="text-sm text-destructive">{status}</p> : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDisableOpen(false)}>{t("cancel")}</Button>
            <Button type="submit" disabled={busy || !password || !code.trim()}>{busy ? t("saving") : t("disableTwoFactor")}</Button>
          </div>
        </form>
      </Modal>
    </section>
  );
}
