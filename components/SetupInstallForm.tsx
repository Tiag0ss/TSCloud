"use client";

import { Banner, Button, Field, PasswordInput, Stack, TextBox } from "@tiag0ss/tsui";
import { useI18n } from "@/lib/i18n/provider";

export function SetupInstallForm({
  mode,
  hasExistingData,
  restoreKey,
  password,
  confirm,
  busy,
  error,
  onMode,
  onRestoreKey,
  onPassword,
  onConfirm,
  onSubmit,
}: {
  mode: "generate" | "restore";
  hasExistingData: boolean;
  restoreKey: string;
  password: string;
  confirm: string;
  busy: boolean;
  error: string;
  onMode: (mode: "generate" | "restore") => void;
  onRestoreKey: (value: string) => void;
  onPassword: (value: string) => void;
  onConfirm: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const { t } = useI18n();
  const activeMode = hasExistingData ? "restore" : mode;
  return (
    <form onSubmit={onSubmit}>
      <Stack gap={3}>
        {hasExistingData ? <Banner tone="warn">{t("setupExistingData")}</Banner> : (
          <Stack direction="row" gap={2}>
            <Button type="button" variant={activeMode === "generate" ? "primary" : "secondary"} onClick={() => onMode("generate")}>
              {t("setupGenerate")}
            </Button>
            <Button type="button" variant={activeMode === "restore" ? "primary" : "secondary"} onClick={() => onMode("restore")}>
              {t("setupRestore")}
            </Button>
          </Stack>
        )}
        {activeMode === "restore" ? (
          <Field label={t("setupRestoreKey")} htmlFor="setup-restore">
            <TextBox id="setup-restore" value={restoreKey} onChange={(e) => onRestoreKey(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
        ) : null}
        <Field label={t("setupPassword")} htmlFor="setup-password">
          <PasswordInput id="setup-password" value={password} onChange={(e) => onPassword(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
        </Field>
        <Field label={t("setupPasswordConfirm")} htmlFor="setup-confirm">
          <PasswordInput id="setup-confirm" value={confirm} onChange={(e) => onConfirm(e.target.value)} autoComplete="new-password" showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
        </Field>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button type="submit" disabled={busy} loading={busy}>
          {busy ? t("loading") : t("continue")}
        </Button>
      </Stack>
    </form>
  );
}
