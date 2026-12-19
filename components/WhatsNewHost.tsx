"use client";

import { useEffect, useRef, useState } from "react";
import { WhatsNewModal } from "@/components/WhatsNewModal";
import {
  acknowledgeWhatsNewSeen,
  fetchWhatsNew,
  markWhatsNewDismissedThisSession,
  wasWhatsNewDismissedThisSession,
  type WhatsNewEntry,
} from "@/lib/whatsNewClient";

export function WhatsNewHost() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<WhatsNewEntry[]>([]);
  const [currentVersion, setCurrentVersion] = useState("");
  const [acknowledging, setAcknowledging] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    let cancelled = false;

    void fetchWhatsNew()
      .then((payload) => {
        if (cancelled) return;
        setCurrentVersion(payload.currentVersion);
        setEntries(payload.entries);
        if (payload.entries.length === 0) return;
        if (wasWhatsNewDismissedThisSession(payload.currentVersion)) return;
        setOpen(true);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, []);

  async function close() {
    setAcknowledging(true);
    markWhatsNewDismissedThisSession(currentVersion || "current");
    try {
      await acknowledgeWhatsNewSeen();
    } catch {
      setOpen(false);
    } finally {
      setAcknowledging(false);
      setOpen(false);
    }
  }

  return (
    <WhatsNewModal
      open={open}
      mode="delta"
      currentVersion={currentVersion}
      entries={entries}
      acknowledging={acknowledging}
      onClose={() => void close()}
    />
  );
}
