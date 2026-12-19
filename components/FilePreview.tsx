"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { OfficePreview } from "@/components/OfficePreview";
import { useI18n } from "@/lib/i18n/provider";
import { canEditFile, previewKind, type PreviewNode } from "@/lib/preview";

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
  const kind = detected === "office" && !office ? "none" : detected;
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const source = src ?? `/api/files/${node.id}`;

  useEffect(() => {
    if (kind !== "text") return;
    let cancelled = false;
    void fetch(source)
      .then(async (res) => {
        if (!res.ok) throw new Error("preview");
        return res.text();
      })
      .then((value) => {
        if (!cancelled) {
          setError(false);
          setText(value);
        }
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, source]);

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
          <Button variant="outline" onClick={() => downloadFile(source)}>{t("download")}</Button>
          {allowEdit && canEditFile(node) && node.access !== "read" ? <Button onClick={onEdit}>{t("edit")}</Button> : null}
          <Button variant="outline" onClick={onClose}>{t("close")}</Button>
        </div>
      </div>
      {kind === "text" ? (
        error ? (
          <p className="p-4 text-sm text-destructive">{t("error")}</p>
        ) : text === null ? (
          <p className="p-4 text-sm text-muted-foreground">{t("loading")}</p>
        ) : (
          <pre className="min-h-0 flex-1 overflow-auto bg-card p-4 font-mono text-sm whitespace-pre-wrap">{text}</pre>
        )
      ) : null}
      {kind === "image" ? (
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-muted/40 p-4">
          <img src={source} alt={node.name} className="max-h-full max-w-full object-contain" />
        </div>
      ) : null}
      {kind === "pdf" ? <iframe title={node.name} src={source} className="min-h-0 flex-1 bg-card" /> : null}
      {kind === "audio" ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <audio controls src={source} className="w-full max-w-xl" />
        </div>
      ) : null}
      {kind === "video" ? (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-black p-4">
          <video controls src={source} className="max-h-full max-w-full" />
        </div>
      ) : null}
      {kind === "office" ? <OfficePreview nodeId={node.id} /> : null}
      {kind === "none" ? (
        <div className="flex flex-1 flex-col items-start gap-3 p-6">
          <p>{t("previewUnavailable")}</p>
          <Button variant="outline" onClick={() => downloadFile(source)}>{t("download")}</Button>
        </div>
      ) : null}
    </div>
  );
}
