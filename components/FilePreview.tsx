"use client";

import { Button } from "@tiag0ss/tsui";
import { MarkdownPreview } from "@tiag0ss/tsui/markdown";
import Image from "next/image";
import { useEffect, useState } from "react";
import { OfficePreview } from "@/components/OfficePreview";
import { useI18n } from "@/lib/i18n/provider";
import { canEditFile, isMarkdownFile, previewKind, type PreviewNode } from "@/lib/preview";
import { downloadVaultFile } from "@/components/drive/download";

export type { PreviewNode };
export { canEditFile };

function downloadFile(src: string) {
  const link = document.createElement("a");
  link.href = src.includes("?") ? `${src}&download=1` : `${src}?download=1`;
  link.click();
}

export function FilePreview({
  node,
  src,
  allowEdit = true,
  office = true,
  onClose,
  onEdit,
}: {
  node: PreviewNode;
  src?: string;
  allowEdit?: boolean;
  office?: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  const { t } = useI18n();
  const detected = previewKind(node);
  const kind = detected === "office" && (!office || node.sealed) ? "none" : detected;
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const source = objectUrl ?? src ?? `/api/files/${node.id}`;

  useEffect(() => {
    let cancelled = false;
    let created: string | null = null;
    async function load() {
      const probe = await fetch(src ?? `/api/files/${node.id}`);
      if (!probe.ok) throw new Error("preview");
      const sealed = node.sealed || probe.headers.get("x-tscloud-sealed") === "1";
      if (!sealed) {
        if (kind !== "text") return;
        const value = await probe.text();
        if (!cancelled) {
          setError(false);
          setText(value);
        }
        return;
      }
      const raw = new Uint8Array(await probe.arrayBuffer());
      const vaultId = probe.headers.get("x-tscloud-vault");
      const { openVaultBytes, readVaultKey } = await import("@/lib/vaultClient");
      const key = vaultId ? readVaultKey(vaultId) : null;
      if (!key) throw new Error("locked");
      const bytes = await openVaultBytes(key, raw);
      if (cancelled) return;
      if (kind === "text") {
        setError(false);
        setText(new TextDecoder().decode(bytes));
        return;
      }
      created = URL.createObjectURL(new Blob([bytes], { type: node.mime }));
      setObjectUrl(created);
    }
    void load().catch(() => {
      if (!cancelled) setError(true);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [kind, node.id, node.mime, node.sealed, src]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-background" role="dialog" aria-label={t("preview")}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-medium">{node.name}</p>
          <p className="text-xs text-muted-foreground">{t("preview")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              if (node.sealed) void downloadVaultFile(node.id, node.name, null);
              else downloadFile(source);
            }}
          >
            {t("download")}
          </Button>
          {allowEdit && canEditFile(node) && node.access !== "read" && !(node.sealed && kind === "none" && /\.(docx|xlsx|pptx)$/i.test(node.name)) ? (
            <Button onClick={onEdit}>{t("edit")}</Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>{t("close")}</Button>
        </div>
      </div>
      {kind === "text" ? (
        error ? (
          <p className="p-4 text-sm text-destructive">{t("error")}</p>
        ) : text === null ? (
          <p className="p-4 text-sm text-muted-foreground">{t("loading")}</p>
        ) : isMarkdownFile(node) ? (
          <div className="tscloud-md-preview min-h-0 flex-1 overflow-auto bg-card p-4">
            <MarkdownPreview markdown={text} />
          </div>
        ) : (
          <pre className="min-h-0 flex-1 overflow-auto bg-card p-4 font-mono text-sm whitespace-pre-wrap">{text}</pre>
        )
      ) : null}
      {kind === "image" && source ? (
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto bg-muted/40 p-4">
          <Image src={source} alt={node.name} fill unoptimized className="object-contain p-4" />
        </div>
      ) : null}
      {kind === "pdf" ? (
        error ? (
          <p className="p-4 text-sm text-destructive">{t("error")}</p>
        ) : !node.sealed || objectUrl ? (
          <iframe title={node.name} src={source} className="min-h-0 flex-1 bg-card" />
        ) : (
          <p className="p-4 text-sm text-muted-foreground">{t("loading")}</p>
        )
      ) : null}
      {kind === "audio" && (!node.sealed || objectUrl) ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <audio controls src={source} className="w-full max-w-xl" />
        </div>
      ) : null}
      {kind === "video" && (!node.sealed || objectUrl) ? (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-black p-4">
          <video controls src={source} className="max-h-full max-w-full" />
        </div>
      ) : null}
      {kind === "office" ? <OfficePreview nodeId={node.id} /> : null}
      {kind === "none" ? (
        <div className="flex flex-1 flex-col items-start gap-3 p-6">
          <p>{node.sealed && /\.(docx|xlsx|pptx)$/i.test(node.name) ? t("vaultOfficeBlocked") : t("previewUnavailable")}</p>
          <Button
            variant="secondary"
            onClick={() => {
              if (node.sealed) void downloadVaultFile(node.id, node.name, null);
              else downloadFile(source);
            }}
          >
            {t("download")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
