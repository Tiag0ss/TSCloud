import type { DropdownItem } from "@tiag0ss/tsui";
import { FILE_TYPES } from "@/components/drive/fileTypes";
import type { MessageKey } from "@/lib/i18n/messages";

export function driveCreateActionItems({
  t,
  files = true,
  onNewFolder,
  onNewFile,
}: {
  t: (key: MessageKey) => string;
  files?: boolean;
  onNewFolder: () => void;
  onNewFile: (ext: string) => void;
}): DropdownItem[] {
  const items: DropdownItem[] = [
    { id: "new-folder", label: t("newFolder"), onClick: onNewFolder },
  ];
  if (files) {
    for (const item of FILE_TYPES) {
      items.push({ id: `new-${item.ext}`, label: t(item.label), onClick: () => onNewFile(item.ext) });
    }
  }
  return items;
}
