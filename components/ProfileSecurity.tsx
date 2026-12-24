"use client";

import { useState } from "react";
import { AdminTabs } from "@/app/admin/_components/AdminTabs";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { ProfileSessions } from "@/components/ProfileSessions";
import { ProfileTwoFactor } from "@/components/ProfileTwoFactor";
import { useI18n } from "@/lib/i18n/provider";

type SecurityTab = "password" | "twoFactor" | "sessions";

export function ProfileSecurity({
  totpEnabled,
  totpDisableLocked,
  onTotpChanged,
}: {
  totpEnabled: boolean;
  totpDisableLocked: boolean;
  onTotpChanged: (enabled: boolean) => void;
}) {
  const { t } = useI18n();
  const [passwordDone, setPasswordDone] = useState(false);
  const [tab, setTab] = useState<SecurityTab>("password");

  return (
    <div className="flex flex-col gap-4">
      <AdminTabs
        tabs={[
          { id: "password", label: t("securityTabPassword") },
          { id: "twoFactor", label: t("securityTabTwoFactor") },
          { id: "sessions", label: t("securityTabSessions") },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "password" ? (
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-medium">{t("changePassword")}</h2>
          <p className="mt-1 mb-4 text-sm text-muted-foreground">{t("profileSecurityLead")}</p>
          {passwordDone ? <p className="text-sm text-muted-foreground">{t("passwordChanged")}</p> : (
            <div className="max-w-md">
              <ChangePasswordForm actionsEnd onDone={() => setPasswordDone(true)} />
            </div>
          )}
        </section>
      ) : null}
      {tab === "twoFactor" ? (
        <ProfileTwoFactor enabled={totpEnabled} lockDisable={totpDisableLocked} onChanged={onTotpChanged} />
      ) : null}
      {tab === "sessions" ? <ProfileSessions /> : null}
    </div>
  );
}
