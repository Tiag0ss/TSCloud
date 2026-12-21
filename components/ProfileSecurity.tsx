"use client";

import { useState } from "react";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { useI18n } from "@/lib/i18n/provider";

export function ProfileSecurity() {
  const { t } = useI18n();
  const [passwordDone, setPasswordDone] = useState(false);

  return (
    <section className="rounded-2xl border bg-card p-5">
      <h2 className="font-medium">{t("changePassword")}</h2>
      <p className="mt-1 mb-4 text-sm text-muted-foreground">{t("profileSecurityLead")}</p>
      {passwordDone ? <p className="text-sm text-muted-foreground">{t("passwordChanged")}</p> : (
        <ChangePasswordForm actionsEnd onDone={() => setPasswordDone(true)} />
      )}
    </section>
  );
}
