"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useI18n } from "@/lib/i18n/provider";

const FOLDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function driveHref(folderId: string | null) {
  if (folderId && FOLDER_ID.test(folderId)) return `/?folder=${encodeURIComponent(folderId)}`;
  return "/";
}

export default function OfficePage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useI18n();
  const [message, setMessage] = useState(t("loading"));
  const [backHref, setBackHref] = useState<string | null>(null);

  useEffect(() => {
    const keep = () => {
      if (document.visibilityState !== "visible") return;
      void fetch("/api/nodes/unlock", { method: "POST" });
      void fetch("/api/auth/activity", { method: "POST" });
    };
    keep();
    const timer = window.setInterval(keep, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/nodes/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        const parentId = typeof data.node?.parentId === "string" ? data.node.parentId : null;
        setBackHref(driveHref(parentId));
      })
      .catch(() => {
        if (!cancelled) setBackHref("/");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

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
        {backHref ? <Link href={backHref} className="text-sm font-medium">{t("back")}</Link> : <span className="text-sm font-medium">{t("back")}</span>}
        {message ? <p className="text-sm text-muted-foreground">{message}</p> : <p className="text-sm text-muted-foreground">{t("appName")}</p>}
      </div>
      <div id="editor" className="min-h-0 flex-1" />
    </main>
  );
}
