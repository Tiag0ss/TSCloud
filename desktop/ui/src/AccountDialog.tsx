import { Banner, Button, Field, InputOtp, Modal, PasswordInput, SearchableSelect, Stack, TextBox } from "@tiag0ss/tsui";
import { useEffect, useState } from "react";
import type { Account } from "./bridge";

type AccountDialogProps = {
  account: Account | null;
  t: (key: string) => string;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

export function AccountDialog({ account, t, onClose, onSaved }: AccountDialogProps) {
  const editing = Boolean(account);
  const [name, setName] = useState(account?.name || "");
  const [server, setServer] = useState(account?.server || "http://127.0.0.1:43127");
  const [username, setUsername] = useState(account?.username || "");
  const [password, setPassword] = useState("");
  const [folder, setFolder] = useState(account?.folder || "");
  const [folderCustom, setFolderCustom] = useState(Boolean(account?.folder));
  const [mode, setMode] = useState<"drive" | "folder">(account?.mode === "folder" ? "folder" : "drive");
  const [challenge, setChallenge] = useState("");
  const [totp, setTotp] = useState("");
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const totpStep = Boolean(challenge);
  const canSubmitTotp = recovery ? Boolean(totp.trim()) : totp.length === 6;

  useEffect(() => {
    if (editing || folderCustom) return;
    void window.tscloud.defaultFolder(name.trim()).then(setFolder);
  }, [editing, folderCustom, name]);

  useEffect(() => {
    if (!totpStep) return;
    if (recovery) {
      document.getElementById("desktop-totp-recovery")?.focus();
      return;
    }
    document.querySelector<HTMLInputElement>(".tsui-otp-cell")?.focus();
  }, [recovery, totpStep]);

  async function submit(nextTotp = totp) {
    setBusy(true);
    setError("");
    const payload = {
      name: name.trim(),
      server: server.trim(),
      username: username.trim(),
      password,
      totp: nextTotp.trim(),
      challenge,
      folder: folder.trim(),
      mode,
    };
    const result = account
      ? await window.tscloud.update({ ...payload, id: account.id })
      : await window.tscloud.add(payload);
    setBusy(false);
    if (result.error === "totp_required" && result.challenge) {
      setChallenge(result.challenge);
      setTotp("");
      setRecovery(false);
      setError(t("totp_required"));
      return;
    }
    if (result.error) {
      setError(t(result.error));
      return;
    }
    await onSaved();
  }

  return (
    <Modal
      open
      title={totpStep ? t("totp") : editing ? t("editAccount") : t("newAccount")}
      onClose={onClose}
      closeLabel={t("cancel")}
      footer={
        totpStep ? (
          <>
            <Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
            <Button type="button" disabled={busy || !canSubmitTotp} loading={busy} onClick={() => void submit()}>
              {t("continue")}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="ghost" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" form="desktop-account-form" disabled={busy} loading={busy}>{t("save")}</Button>
          </>
        )
      }
    >
      {totpStep ? (
        <Stack gap={3}>
          {recovery ? (
            <Field label={t("recoveryCode")} htmlFor="desktop-totp-recovery">
              <TextBox id="desktop-totp-recovery" value={totp} onChange={(event) => setTotp(event.target.value)} autoComplete="one-time-code" />
            </Field>
          ) : (
            <Field label={t("totp")}>
              <InputOtp value={totp} onChange={setTotp} disabled={busy} invalid={Boolean(error) && error !== t("totp_required")} />
            </Field>
          )}
          {error ? <Banner tone={error === t("totp_required") ? "warn" : "error"}>{error}</Banner> : null}
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setRecovery((value) => !value);
              setTotp("");
              setError("");
            }}
          >
            {recovery ? t("useAuthenticatorCode") : t("useRecoveryCode")}
          </Button>
        </Stack>
      ) : (
        <form
          id="desktop-account-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Stack gap={3}>
            <Field label={t("name")} htmlFor="desktop-name" required>
              <TextBox id="desktop-name" value={name} onChange={(event) => setName(event.target.value)} />
            </Field>
            <Field label={t("server")} htmlFor="desktop-server" required>
              <TextBox id="desktop-server" value={server} onChange={(event) => setServer(event.target.value)} />
            </Field>
            <Field label={t("username")} htmlFor="desktop-username" required>
              <TextBox id="desktop-username" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
            </Field>
            <Field label={t("password")} htmlFor="desktop-password" required={!editing} hint={editing ? t("passwordKeep") : undefined}>
              <PasswordInput
                id="desktop-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                showLabel={t("showPassword")}
                hideLabel={t("hidePassword")}
              />
            </Field>
            <Field label={t("folder")} htmlFor="desktop-folder" hint={t("folderHint")}>
              <Stack direction="row" gap={2}>
                <TextBox
                  id="desktop-folder"
                  value={folder}
                  onChange={(event) => {
                    setFolder(event.target.value);
                    setFolderCustom(Boolean(event.target.value.trim()));
                  }}
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    const chosen = await window.tscloud.chooseFolder();
                    if (!chosen) return;
                    setFolder(chosen);
                    setFolderCustom(true);
                  }}
                >
                  {t("choose")}
                </Button>
              </Stack>
            </Field>
            <Field label={t("mode")}>
              <SearchableSelect
                value={mode}
                onChange={(value) => setMode(value === "folder" ? "folder" : "drive")}
                options={[
                  { value: "drive", label: t("drive") },
                  { value: "folder", label: t("syncFolder") },
                ]}
              />
            </Field>
            {error ? <Banner tone="error">{error}</Banner> : null}
          </Stack>
        </form>
      )}
    </Modal>
  );
}
