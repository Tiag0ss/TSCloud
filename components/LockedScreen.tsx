"use client";

import { AuthShell, Banner, Stack } from "@tiag0ss/tsui";
import { useEffect } from "react";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

export function LockedScreen({ setupRequired }: { setupRequired: boolean }) {
  const { t } = useI18n();

  useEffect(() => {
    const timer = window.setInterval(() => {
      fetch("/api/setup")
        .then((res) => res.json())
        .then((data) => {
          if (data.locked !== true && data.setupRequired !== true) window.location.reload();
        })
        .catch(() => undefined);
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <main className="tscloud-auth-page relative isolate min-h-screen overflow-hidden bg-[url('/brand/login.svg')] bg-cover bg-center">
      <div className="absolute inset-0 bg-background/40 dark:bg-background/62" aria-hidden />
      <div className="absolute right-4 top-4 z-10 sm:right-6 sm:top-6">
        <UserMenu align="end" />
      </div>
      <AuthShell
        title={setupRequired ? t("setupTitle") : t("lockedTitle")}
        description={setupRequired ? t("setupLead") : t("lockedLead")}
        brand={t("appName")}
        logoUrl="/brand/mark.svg"
      >
        <Stack gap={3}>
          <Banner tone="warn">{setupRequired ? t("setupLead") : t("lockedWaiting")}</Banner>
          {setupRequired ? null : (
            <>
              <p className="text-sm text-muted-foreground">{t("lockedDocker")}</p>
              <pre className="overflow-x-auto rounded-md bg-muted px-3 py-2 text-xs">docker compose exec -it app npm run unlock</pre>
              <p className="text-sm text-muted-foreground">{t("lockedLocal")}</p>
              <pre className="overflow-x-auto rounded-md bg-muted px-3 py-2 text-xs">npm run unlock</pre>
            </>
          )}
        </Stack>
      </AuthShell>
    </main>
  );
}
