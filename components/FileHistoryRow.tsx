"use client";

import { Button } from "@/components/ui/button";
import { formatSize, formatWhen } from "@/components/drive/format";
import { useI18n } from "@/lib/i18n/provider";

export type HistoryVersionItem = {
  id: string;
  version: number;
  mime: string;
  size: number;
  createdAt: string;
  current: boolean;
  available: boolean;
};

export function FileHistoryRow({
  item,
  pending,
  busy,
  onPreview,
  onDownload,
  onAskRestore,
  onCancelRestore,
  onRestore,
}: {
  item: HistoryVersionItem;
  pending: boolean;
  busy: boolean;
  onPreview: () => void;
  onDownload: () => void;
  onAskRestore: () => void;
  onCancelRestore: () => void;
  onRestore: () => void;
}) {
  const { t, locale } = useI18n();
  return (
    <li className="flex flex-col gap-2 rounded-xl border px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">
            {item.current ? t("currentVersion") : `${t("versionLabel")} ${item.version}`}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatWhen(item.createdAt, locale)} · {formatSize(item.size)}
          </p>
        </div>
        {item.available ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={onPreview}>{t("preview")}</Button>
            <Button size="sm" variant="outline" onClick={onDownload}>{t("download")}</Button>
            {!item.current ? (
              pending ? (
                <>
                  <Button size="sm" variant="outline" disabled={busy} onClick={onCancelRestore}>
                    {t("cancel")}
                  </Button>
                  <Button size="sm" disabled={busy} onClick={onRestore}>
                    {busy ? t("saving") : t("restore")}
                  </Button>
                </>
              ) : (
                <Button size="sm" variant="outline" onClick={onAskRestore}>{t("restore")}</Button>
              )
            ) : null}
          </div>
        ) : null}
      </div>
      {!item.available ? <p className="text-xs text-muted-foreground">{t("historyContentGone")}</p> : null}
    </li>
  );
}
