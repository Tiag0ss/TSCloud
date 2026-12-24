"use client";

import { BrandLogo } from "@/components/BrandLogo";
import { ProfileTwoFactor } from "@/components/ProfileTwoFactor";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/provider";

export function TotpRequired({ onReady }: { onReady: () => void }) {
  const { t } = useI18n();

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="flex w-full max-w-md flex-col gap-4">
        <BrandLogo size={32} />
        <div>
          <h1 className="text-lg font-semibold">{t("totpSetupRequired")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("totpSetupRequiredLead")}</p>
        </div>
        <ProfileTwoFactor enabled={false} required onChanged={() => onReady()} />
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await fetch("/api/auth", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action: "logout" }),
            });
            window.location.reload();
          }}
        >
          {t("logout")}
        </Button>
      </div>
    </main>
  );
}
