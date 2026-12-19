"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n/provider";
import type { WhatsNewEntry } from "@/lib/whatsNewClient";

function compareSemverDesc(a: string, b: string) {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    const delta = (pb[i] || 0) - (pa[i] || 0);
    if (delta !== 0) return delta;
  }
  return 0;
}

export function WhatsNewModal({
  open,
  mode,
  currentVersion,
  entries,
  acknowledging = false,
  onClose,
}: {
  open: boolean;
  mode: "delta" | "full";
  currentVersion: string;
  entries: WhatsNewEntry[];
  acknowledging?: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const sorted = [...entries].sort((a, b) => compareSemverDesc(a.version, b.version));
  const acknowledge = mode === "delta";

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !acknowledging) onClose(); }}>
      <DialogContent className="flex max-h-[min(640px,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg" showCloseButton={!acknowledge}>
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle>{acknowledge ? t("whatsNewSinceLastVisit") : t("whatsNew")}</DialogTitle>
          <DialogDescription>
            {t("whatsNewCurrentVersion").replace("{version}", currentVersion)}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-5 overflow-auto px-5 py-4">
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("whatsNewEmpty")}</p>
          ) : (
            sorted.map((entry) => (
              <section key={entry.version} className="space-y-2">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className="text-sm font-semibold">
                    {entry.version}
                    {entry.title ? ` — ${entry.title}` : ""}
                  </h3>
                  {entry.date ? <span className="text-xs text-muted-foreground">{entry.date}</span> : null}
                </div>
                <ul className="list-disc space-y-1.5 pl-5 text-sm">
                  {entry.items.map((item, index) => (
                    <li key={`${entry.version}-${index}`}>{item}</li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
        <DialogFooter className="mx-0 mb-0 rounded-none">
          <Button type="button" disabled={acknowledging} onClick={onClose}>
            {acknowledging ? t("whatsNewSaving") : acknowledge ? t("whatsNewGotIt") : t("close")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
