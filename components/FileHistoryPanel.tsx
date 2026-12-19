"use client";

import { useEffect, useState } from "react";
import { FileHistoryRow, type HistoryVersionItem } from "@/components/FileHistoryRow";
import { FilePreview } from "@/components/FilePreview";
import { useI18n } from "@/lib/i18n/provider";

export function FileHistoryPanel({
  fileId,
  fileName,
  onRestored,
  onPreviewOpen,
}: {
  fileId: string;
  fileName: string;
  onRestored: () => void;
  onPreviewOpen?: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const [versions, setVersions] = useState<HistoryVersionItem[] | null>(null);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<HistoryVersionItem | null>(null);

  function showPreview(item: HistoryVersionItem | null) {
    setPreview(item);
    onPreviewOpen?.(Boolean(item));
  }

  async function load() {
    const res = await fetch(`/api/files/${fileId}/history`);
    const data = await res.json();
    if (!res.ok) {
      setError(true);
      setVersions([]);
      return;
    }
    setError(false);
    setVersions(data.versions ?? []);
  }

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/files/${fileId}/history`)
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          setError(true);
          setVersions([]);
          return;
        }
        setError(false);
        setVersions(data.versions ?? []);
      })
      .catch(() => {
        if (cancelled) return;
        setError(true);
        setVersions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [fileId]);

  if (!versions) return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  if (error) return <p className="text-sm text-destructive">{t("error")}</p>;

  const earlier = versions.filter((item) => !item.current);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{fileName}</p>
      {earlier.length === 0 ? <p className="text-sm text-muted-foreground">{t("historyEmpty")}</p> : null}
      <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
        {versions.map((item) => (
          <FileHistoryRow
            key={item.id}
            item={item}
            pending={pending === item.id}
            busy={busy}
            onPreview={() => showPreview(item)}
            onDownload={() => {
              const link = document.createElement("a");
              link.href = `/api/files/${fileId}/history/${item.id}?download=1`;
              link.click();
            }}
            onAskRestore={() => setPending(item.id)}
            onCancelRestore={() => setPending(null)}
            onRestore={async () => {
              setBusy(true);
              const res = await fetch(`/api/files/${fileId}/history/${item.id}`, { method: "POST" });
              setBusy(false);
              setPending(null);
              if (!res.ok) {
                setError(true);
                return;
              }
              await load();
              onRestored();
            }}
          />
        ))}
      </ul>
      {pending ? <p className="text-xs text-muted-foreground">{t("confirmRestore")}</p> : null}
      {preview ? (
        <FilePreview
          node={{ id: fileId, name: fileName, mime: preview.mime, size: preview.size, access: "read" }}
          src={preview.current ? `/api/files/${fileId}` : `/api/files/${fileId}/history/${preview.id}`}
          allowEdit={false}
          office={preview.current}
          onClose={() => showPreview(null)}
          onEdit={() => showPreview(null)}
        />
      ) : null}
    </div>
  );
}
