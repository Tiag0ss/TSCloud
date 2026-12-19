"use client";

import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/provider";

export function DriveToolbar({
  busy,
  readOnly = false,
  onNewFolder,
  onNewFile,
  onUpload,
}: {
  busy: boolean;
  readOnly?: boolean;
  onNewFolder: () => void;
  onNewFile: () => void;
  onUpload: (files: FileList | null) => void;
}) {
  const { t } = useI18n();
  if (readOnly) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-3 md:px-6">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button />}>{t("newItem")}</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={onNewFolder}>{t("newFolder")}</DropdownMenuItem>
          <DropdownMenuItem onClick={onNewFile}>{t("newFile")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm">
        <Upload className="size-3.5" />
        {busy ? t("loading") : t("upload")}
        <input className="hidden" type="file" multiple onChange={(e) => onUpload(e.target.files)} />
      </label>
    </div>
  );
}
