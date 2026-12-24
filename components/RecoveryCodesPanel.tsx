"use client";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/provider";

export function RecoveryCodesPanel({
  codes,
  copied,
  onCopied,
  onDone,
}: {
  codes: string[];
  copied: boolean;
  onCopied: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
        {codes.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            await navigator.clipboard.writeText(codes.join("\n"));
            onCopied();
          }}
        >
          {copied ? t("codesCopied") : t("copyCodes")}
        </Button>
        <Button type="button" onClick={onDone}>{t("savedRecoveryCodes")}</Button>
      </div>
    </div>
  );
}
