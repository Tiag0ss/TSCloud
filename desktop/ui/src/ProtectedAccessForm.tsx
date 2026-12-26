import { Button, Field, PasswordInput, RadioGroup, Stack } from "@tiag0ss/tsui";
import { useEffect, useState } from "react";

type ProtectedAccessFormProps = {
  folderId: string;
  t: (key: string) => string;
  onCancel: () => void;
  onGranted: () => Promise<void>;
  onError: (message: string) => void;
  accountId: string;
};

export function ProtectedAccessForm({ folderId, accountId, t, onCancel, onGranted, onError }: ProtectedAccessFormProps) {
  const [password, setPassword] = useState("");
  const [access, setAccess] = useState("session");
  const [busy, setBusy] = useState(false);
  const passwordId = `protected-password-${folderId}`;

  useEffect(() => {
    document.getElementById(passwordId)?.focus();
  }, [passwordId]);

  async function submit() {
    if (!password) return;
    setBusy(true);
    onError("");
    const result = await window.tscloud.grantProtected({
      id: accountId,
      folderId,
      password,
      persist: access === "always",
    });
    setPassword("");
    setBusy(false);
    if (result.error) {
      onError(t(result.error));
      return;
    }
    await onGranted();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Stack gap={3}>
        <Field label={t("folderPassword")} htmlFor={passwordId} required>
          <PasswordInput
            id={passwordId}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="off"
            preventAutofill
            showLabel={t("showPassword")}
            hideLabel={t("hidePassword")}
          />
        </Field>
        <RadioGroup
          name={`protected-access-${folderId}`}
          value={access}
          onChange={setAccess}
          options={[
            { value: "always", label: t("protectedAlways") },
            { value: "session", label: t("protectedSession") },
          ]}
        />
        <Stack direction="row" gap={2}>
          <Button type="submit" size="sm" disabled={busy || !password} loading={busy}>{t("protectedConfirm")}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>{t("cancel")}</Button>
        </Stack>
      </Stack>
    </form>
  );
}
