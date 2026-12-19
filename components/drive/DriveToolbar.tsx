"use client";

import { Download, FolderInput, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DriveCreateActions } from "@/components/drive/DriveCreateActions";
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
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button />}>{t("newItem")}</DropdownMenuTrigger>
            <DropdownMenuContent>
              <DriveCreateActions Item={DropdownMenuItem} onNewFolder={onNewFolder} onNewFile={onNewFile} />
            </DropdownMenuContent>
          </DropdownMenu>
          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm">
            <Upload className="size-3.5" />
            {busy ? t("loading") : t("upload")}
            <input className="hidden" type="file" multiple onChange={(e) => onUpload(e.target.files)} />
          </label>
        </>
      )}
      {selectedCount > 0 && onDownloadSelected ? (
        <Button variant="outline" onClick={onDownloadSelected}>
          <Download className="size-3.5" />
          {t("downloadSelected")}
        </Button>
      ) : canDownloadFolder && onDownloadFolder ? (
        <Button variant="outline" onClick={onDownloadFolder}>
          <Download className="size-3.5" />
          {t("download")}
        </Button>
      ) : null}
      {selectedCount > 0 && onMoveSelected ? (
        <Button variant="outline" onClick={onMoveSelected}>
          <FolderInput className="size-3.5" />
          {t("move")}
        </Button>
      ) : null}
      {trashView && onEmptyTrash ? (
        <Button variant="outline" onClick={onEmptyTrash}>{t("emptyTrash")}</Button>
      ) : null}
      {selectedCount > 0 && onDeleteSelected ? (
        <Button variant="outline" onClick={onDeleteSelected}>
          <Trash2 className="size-3.5" />
          {t("deleteSelected")}
        </Button>
      ) : null}
    </div>
  );
}
