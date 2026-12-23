"use client";

import { useState } from "react";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { ProfileSessions } from "@/components/ProfileSessions";
import { ProfileTwoFactor } from "@/components/ProfileTwoFactor";
import { useI18n } from "@/lib/i18n/provider";

export function ProfileSecurity({ totpEnabled, onTotpChanged }: { totpEnabled: boolean; onTotpChanged: (enabled: boolean) => void }) {
  const { t } = useI18n();
  const [passwordDone, setPasswordDone] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-2xl border bg-card p-5">
        <h2 className="font-medium">{t("changePassword")}</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">{t("profileSecurityLead")}</p>
        {passwordDone ? <p className="text-sm text-muted-foreground">{t("passwordChanged")}</p> : (
          <ChangePasswordForm actionsEnd onDone={() => setPasswordDone(true)} />
        )}
      </section>
      <ProfileTwoFactor enabled={totpEnabled} onChanged={onTotpChanged} />
      <ProfileSessions />
    </div>
  );
}
