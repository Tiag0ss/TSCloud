"use client";

import { useEffect, useState } from "react";
import { AdminTabs } from "@/app/admin/_components/AdminTabs";
import { ProfileAccountForm } from "@/components/ProfileAccountForm";
import { ProfileHeader } from "@/components/ProfileHeader";
import { ProfileSecurity } from "@/components/ProfileSecurity";
import { ProfileStorage } from "@/components/ProfileStorage";
import { useI18n } from "@/lib/i18n/provider";

type Profile = {
  username: string;
  email: string;
  role: "user" | "admin";
  storageBytes: number;
  quotaBytes: number | null;
  totpEnabled: boolean;
  totpDisableLocked: boolean;
};

type ProfileTab = "account" | "security";

export function ProfilePanel() {
  const { t } = useI18n();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<ProfileTab>("account");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth")
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        const user = data.user;
        if (!res.ok || !user || typeof user.username !== "string" || typeof user.email !== "string") {
          setError(true);
          return;
        }
        setProfile({
          username: user.username,
          email: user.email,
          role: user.role === "admin" ? "admin" : "user",
          storageBytes: typeof user.storageBytes === "number" ? user.storageBytes : 0,
          quotaBytes: typeof user.quotaBytes === "number" ? user.quotaBytes : null,
          totpEnabled: Boolean(user.totpEnabled),
          totpDisableLocked: Boolean(user.totpDisableLocked),
        });
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <p className="px-4 py-8 text-sm text-destructive md:px-6">{t("error")}</p>;
  if (!profile) return <p className="px-4 py-8 text-muted-foreground md:px-6">{t("loading")}</p>;

  return (
    <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <ProfileHeader username={profile.username} email={profile.email} role={profile.role} />
        <ProfileStorage storageBytes={profile.storageBytes} quotaBytes={profile.quotaBytes} />
        <AdminTabs
          tabs={[
            { id: "account", label: t("profileTabAccount") },
            { id: "security", label: t("profileTabSecurity") },
          ]}
          active={tab}
          onChange={setTab}
        />
        {tab === "account" ? (
          <ProfileAccountForm username={profile.username} email={profile.email} onSaved={(email) => setProfile({ ...profile, email })} />
        ) : (
          <ProfileSecurity
            totpEnabled={profile.totpEnabled}
            totpDisableLocked={profile.totpDisableLocked}
            onTotpChanged={(totpEnabled) => setProfile({ ...profile, totpEnabled })}
          />
        )}
      </div>
    </main>
  );
}
