"use client";

import { Banner, Button, Field, PasswordInput, Stack, TextBox } from "@tiag0ss/tsui";
import { useEffect } from "react";
import { useI18n } from "@/lib/i18n/provider";

export function AuthCredentialsForm({
  mode,
  step,
  registrationOpen,
  username,
  email,
  password,
  error,
  notice,
  busy,
  onUsername,
  onEmail,
  onPassword,
  onMode,
  onContinue,
  onBack,
  onSubmit,
}: {
  mode: "login" | "register" | "forgot";
  step: "identity" | "password";
  registrationOpen: boolean;
  username: string;
  email: string;
  password: string;
  error: string;
  notice: string;
  busy: boolean;
  onUsername: (value: string) => void;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onMode: (mode: "login" | "register" | "forgot") => void;
  onContinue: () => void;
  onBack: () => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const { t } = useI18n();
  const identityReady = Boolean(username.trim()) && (mode !== "register" || Boolean(email.trim()));
  const focusId = mode !== "forgot" && step === "password" ? "password" : "username";

  useEffect(() => {
    document.getElementById(focusId)?.focus();
  }, [focusId, mode, step]);

  if (mode !== "forgot" && step === "password") {
    return (
      <form onSubmit={onSubmit}>
        <Stack gap={3}>
          <Field label={t("password")} htmlFor="password">
            <PasswordInput id="password" value={password} onChange={(e) => onPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} showLabel={t("showPassword")} hideLabel={t("hidePassword")} />
          </Field>
          {error ? <Banner tone="error">{error}</Banner> : null}
          <Button type="submit" disabled={busy || !password} loading={busy}>
            {busy ? t("loading") : mode === "login" ? t("login") : t("register")}
          </Button>
          {mode === "login" ? (
            <Button type="button" variant="ghost" onClick={() => onMode("forgot")}>
              {t("forgotPassword")}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onBack}>
            {t("useDifferentAccount")}
          </Button>
        </Stack>
      </form>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (mode === "forgot") {
          onSubmit(event);
          return;
        }
        onContinue();
      }}
    >
      <Stack gap={3}>
        {registrationOpen && mode !== "forgot" ? (
          <Stack direction="row" gap={2}>
            <Button type="button" variant={mode === "login" ? "primary" : "secondary"} onClick={() => onMode("login")}>
              {t("login")}
            </Button>
            <Button type="button" variant={mode === "register" ? "primary" : "secondary"} onClick={() => onMode("register")}>
              {t("register")}
            </Button>
          </Stack>
        ) : null}
        <Field label={mode === "login" || mode === "forgot" ? t("usernameOrEmail") : t("username")} htmlFor="username">
          <TextBox id="username" value={username} onChange={(e) => onUsername(e.target.value)} autoComplete="username" />
        </Field>
        {mode === "register" ? (
          <Field label={t("email")} htmlFor="email">
            <TextBox id="email" type="email" value={email} onChange={(e) => onEmail(e.target.value)} autoComplete="email" />
          </Field>
        ) : null}
        {error ? <Banner tone="error">{error}</Banner> : null}
        {notice ? <Banner tone="success">{notice}</Banner> : null}
        <Button type="submit" disabled={busy || (mode !== "forgot" && !identityReady)} loading={busy}>
          {busy ? t("loading") : mode === "forgot" ? t("resetPassword") : t("continue")}
        </Button>
        {mode === "login" ? (
          <Button type="button" variant="ghost" onClick={() => onMode("forgot")}>
            {t("forgotPassword")}
          </Button>
        ) : null}
        {mode === "forgot" ? (
          <Button type="button" variant="ghost" onClick={() => onMode("login")}>
            {t("login")}
          </Button>
        ) : null}
      </Stack>
    </form>
  );
}
