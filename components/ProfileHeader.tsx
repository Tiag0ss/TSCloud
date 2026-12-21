"use client";

import { UserAvatar } from "@/components/UserAvatar";
import { useI18n } from "@/lib/i18n/provider";

export function ProfileHeader({
  username,
  email,
  role,
}: {
  username: string;
  email: string;
  role: "user" | "admin";
}) {
  const { t } = useI18n();
  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="flex items-start gap-4">
        <UserAvatar name={username} size={72} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-xl font-semibold tracking-tight">{username}</p>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${role === "admin" ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"}`}>
              {role === "admin" ? t("roleAdmin") : t("roleUser")}
            </span>
          </div>
          <p className="mt-0.5 break-all text-sm text-muted-foreground">{email}</p>
        </div>
      </div>
    </section>
  );
}
