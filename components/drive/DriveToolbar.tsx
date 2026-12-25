"use client";

import { Download, FolderInput, Trash2, Upload } from "lucide-react";
import { Button, DropdownMenu } from "@tiag0ss/tsui";
import { driveCreateActionItems } from "@/components/drive/DriveCreateActions";
import { useI18n } from "@/lib/i18n/provider";

export function DriveToolbar({
  busy,
  readOnly = false,
  trashView = false,
  foldersOnly = false,
  selectedCount = 0,
  canDownloadFolder = false,
  onNewFolder,
  onNewFile,
  onUpload,
  onDownloadFolder,
  onDownloadSelected,
  onMoveSelected,
  onDeleteSelected,
  onEmptyTrash,
}: {
  busy: boolean;
  readOnly?: boolean;
  trashView?: boolean;
  foldersOnly?: boolean;
  selectedCount?: number;
  canDownloadFolder?: boolean;
  onNewFolder: () => void;
  onNewFile: (ext: string) => void;
  onUpload: (files: FileList | null) => void;
  onDownloadFolder?: () => void;
  onDownloadSelected?: () => void;
  onMoveSelected?: () => void;
  onDeleteSelected?: () => void;
  onEmptyTrash?: () => void;
}) {
  const { t } = useI18n();
  if (readOnly && selectedCount === 0 && !canDownloadFolder && !trashView) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
      {readOnly ? null : foldersOnly ? (
        <Button onClick={onNewFolder}>{t("newFolder")}</Button>
      ) : (
        <>
          <DropdownMenu
            label={t("newItem")}
            items={driveCreateActionItems({ t, onNewFolder, onNewFile })}
          />
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm">
            <Upload className="size-3.5" />
            {busy ? t("loading") : t("upload")}
            <input className="hidden" type="file" multiple onChange={(e) => onUpload(e.target.files)} />
          </label>
        </>
      )}
      {selectedCount > 0 && onDownloadSelected ? (
        <Button variant="secondary" icon={<Download className="size-3.5" />} onClick={onDownloadSelected}>
          {t("downloadSelected")}
        </Button>
      ) : canDownloadFolder && onDownloadFolder ? (
        <Button variant="secondary" icon={<Download className="size-3.5" />} onClick={onDownloadFolder}>
          {t("download")}
        </Button>
      ) : null}
      {selectedCount > 0 && onMoveSelected ? (
        <Button variant="secondary" icon={<FolderInput className="size-3.5" />} onClick={onMoveSelected}>
          {t("move")}
        </Button>
      ) : null}
      {trashView && onEmptyTrash ? (
        <Button variant="secondary" onClick={onEmptyTrash}>{t("emptyTrash")}</Button>
      ) : null}
      {selectedCount > 0 && onDeleteSelected ? (
        <Button variant="secondary" icon={<Trash2 className="size-3.5" />} onClick={onDeleteSelected}>
          {t("deleteSelected")}
        </Button>
      ) : null}
    </div>
  );
}
