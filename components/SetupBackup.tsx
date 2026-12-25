"use client";

import { Banner, Button, Checkbox, Field, Stack, TextArea } from "@tiag0ss/tsui";
import { useI18n } from "@/lib/i18n/provider";

export function SetupBackup({
  masterKey,
  saved,
  busy,
  error,
  onSaved,
  onBack,
  onConfirm,
}: {
  masterKey: string;
  saved: boolean;
  busy: boolean;
  error: string;
  onSaved: (value: boolean) => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const { t } = useI18n();
  return (
    <Stack gap={3}>
      <p className="text-sm text-muted-foreground">{t("setupBackupLead")}</p>
      <Field label={t("setupBackupTitle")} htmlFor="setup-backup">
        <TextArea id="setup-backup" rows={3} readOnly value={masterKey} className="font-mono text-sm" />
      </Field>
      <Checkbox label={t("setupBackupSaved")} checked={saved} onChange={(e) => onSaved(e.target.checked)} />
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button type="button" disabled={busy || !saved} loading={busy} onClick={onConfirm}>
        {busy ? t("saving") : t("continue")}
      </Button>
      <Button type="button" variant="ghost" onClick={onBack}>
        {t("cancel")}
      </Button>
    </Stack>
  );
}
