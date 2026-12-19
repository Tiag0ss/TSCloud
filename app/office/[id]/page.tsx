"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useI18n } from "@/lib/i18n/provider";

export default function OfficePage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const [message, setMessage] = useState(t("loading"));

  useEffect(() => {
    const keep = () => {
      if (document.visibilityState === "visible") void fetch("/api/nodes/unlock", { method: "POST" });
    };
    keep();
    const timer = window.setInterval(keep, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function open() {
      const res = await fetch(`/api/office/${id}`);
      const data = await res.json();
      if (cancelled) return;
      if (!res.ok) {
        setMessage(t("officeDown"));
        return;
      }
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = data.api;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("script"));
        document.body.appendChild(script);
      });
      const docs = (window as unknown as { DocsAPI?: { DocEditor: new (id: string, config: unknown) => void } }).DocsAPI;
      if (!docs) {
        setMessage(t("officeDown"));
        return;
      }
      setMessage("");
      new docs.DocEditor("editor", {
        ...data.config,
        width: "100%",
        height: "100%",
      });
    }
    open().catch(() => setMessage(t("officeDown")));
    return () => {
      cancelled = true;
    };
  }, [id, t]);

  return (
    <main className="flex h-screen flex-col">
      <div className="flex items-center justify-between border-b bg-card px-4 py-2">
        <Link href="/" className="text-sm font-medium">{t("back")}</Link>
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : <p className="text-sm text-muted-foreground">{t("appName")}</p>}
      </div>
      <div id="editor" className="min-h-0 flex-1" />
    </main>
  );
}
