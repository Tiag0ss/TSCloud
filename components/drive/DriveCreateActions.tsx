"use client";

import type { ComponentType, ReactNode } from "react";
import { FILE_TYPES } from "@/components/drive/fileTypes";
import { useI18n } from "@/lib/i18n/provider";

type ActionItem = ComponentType<{
  onClick?: () => void;
  children?: ReactNode;
}>;

export function DriveCreateActions({
  Item,
  files = true,
  onNewFolder,
  onNewFile,
}: {
  Item: ActionItem;
  files?: boolean;
  onNewFolder: () => void;
  onNewFile: (ext: string) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <Item onClick={onNewFolder}>{t("newFolder")}</Item>
      {files
        ? FILE_TYPES.map((item) => (
            <Item key={item.ext} onClick={() => onNewFile(item.ext)}>
              {t(item.label)}
            </Item>
          ))
        : null}
    </>
  );
}
