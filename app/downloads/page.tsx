"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import { SyncAppsPanel } from "@/components/SyncAppsPanel";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

export default function DownloadsPage() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b px-4 py-3 md:px-6">
        <div>
          <BrandLogo size={28} />
          <h1 className="mt-1 text-lg font-semibold">{t("clientsTitle")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm">{t("root")}</Link>
          <UserMenu />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-8">
        <SyncAppsPanel />
      </main>
    </div>
  );
}
