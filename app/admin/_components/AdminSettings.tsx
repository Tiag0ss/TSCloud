"use client";

import { useState } from "react";
import { AdminHistorySettings } from "@/app/admin/_components/AdminHistorySettings";
import { AdminSmtpSettings } from "@/app/admin/_components/AdminSmtpSettings";
import { AdminTabs } from "@/app/admin/_components/AdminTabs";
import { useI18n } from "@/lib/i18n/provider";

type SettingsTab = "history" | "email";

export function AdminSettings() {
  const { t } = useI18n();
  const [tab, setTab] = useState<SettingsTab>("history");

  return (
    <div className="flex flex-col gap-4">
      <AdminTabs
        tabs={[
          { id: "history", label: t("history") },
          { id: "email", label: t("adminEmail") },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === "history" ? <AdminHistorySettings /> : <AdminSmtpSettings />}
    </div>
  );
}
