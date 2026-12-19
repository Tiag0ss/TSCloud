"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/provider";

type DocsApi = {
  DocEditor: new (id: string, config: unknown) => { destroyEditor?: () => void };
};

function docsApi() {
  return (window as unknown as { DocsAPI?: DocsApi }).DocsAPI;
}

export function OfficePreview({ nodeId }: { nodeId: string }) {
  const { t } = useI18n();
  const [message, setMessage] = useState(t("loading"));
  const holder = `office-preview-${nodeId}`;

  useEffect(() => {
    let cancelled = false;
    let editor: { destroyEditor?: () => void } | null = null;
    async function open() {
      const res = await fetch(`/api/office/${nodeId}?mode=view`);
      const data = await res.json();
      if (cancelled) return;
      if (!res.ok) {
        setMessage(t("officeDown"));
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const existing = document.querySelector<HTMLScriptElement>("script[data-onlyoffice]");
        if (existing) {
          if (docsApi()) {
            resolve();
            return;
          }
          existing.addEventListener("load", () => resolve(), { once: true });
          existing.addEventListener("error", () => reject(new Error("script")), { once: true });
          return;
        }
        const script = document.createElement("script");
        script.src = data.api;
        script.dataset.onlyoffice = "1";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("script"));
        document.body.appendChild(script);
      });
      const docs = docsApi();
      if (!docs || cancelled) {
        if (!cancelled) setMessage(t("officeDown"));
        return;
      }
      setMessage("");
      editor = new docs.DocEditor(holder, {
        ...data.config,
        width: "100%",
        height: "100%",
      });
    }
    open().catch(() => {
      if (!cancelled) setMessage(t("officeDown"));
    });
    return () => {
      cancelled = true;
      editor?.destroyEditor?.();
    };
  }, [holder, nodeId, t]);

  return (
    <div className="relative min-h-0 flex-1 bg-card">
      {message ? <p className="absolute inset-x-0 top-0 z-10 bg-card px-4 py-3 text-sm text-muted-foreground">{message}</p> : null}
      <div id={holder} className="h-full min-h-[70vh]" />
    </div>
  );
}
