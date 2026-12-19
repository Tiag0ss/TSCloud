"use client";

import Link from "next/link";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

export default function DownloadsPage() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b px-4 py-3 md:px-6">
        <div>
          <p className="text-sm font-semibold">{t("appName")}</p>
          <h1 className="text-lg font-semibold">{t("clientsTitle")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm">{t("root")}</Link>
          <UserMenu />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-8">
        <p className="text-muted-foreground">{t("downloadsLead")}</p>
        <p>{t("clientsBody")}</p>
        <p className="text-sm text-muted-foreground">{t("conflictNote")}</p>
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-medium">{t("linuxClient")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t("runClient")}</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3 text-sm">node desktop/client.mjs</pre>
        </section>
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-medium">{t("windowsClient")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{t("runClient")}</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-3 text-sm">node desktop/client.mjs</pre>
        </section>
      </main>
    </div>
  );
}
