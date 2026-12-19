"use client";

import { useEffect, useState } from "react";
import { WhatsNewModal } from "@/components/WhatsNewModal";
import { fetchWhatsNew, type WhatsNewEntry } from "@/lib/whatsNewClient";

export function WhatsNewDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [entries, setEntries] = useState<WhatsNewEntry[]>([]);
  const [currentVersion, setCurrentVersion] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchWhatsNew({ full: true })
      .then((payload) => {
        if (cancelled) return;
        setCurrentVersion(payload.currentVersion);
        setEntries(payload.entries);
      })
      .catch(() => {
        if (!cancelled) {
          setEntries([]);
          onOpenChange(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, onOpenChange]);

  return (
    <WhatsNewModal
      open={open}
      mode="full"
      currentVersion={currentVersion}
      entries={entries}
      onClose={() => onOpenChange(false)}
    />
  );
}
