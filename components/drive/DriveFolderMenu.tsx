import type { DropdownItem } from "@tiag0ss/tsui";
import { driveCreateActionItems } from "@/components/drive/DriveCreateActions";
import { driveNodeActionItems } from "@/components/drive/DriveNodeActions";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import type { MessageKey } from "@/lib/i18n/messages";

export function folderMenuItems({
  folder,
  favorite,
  canCreate,
  canCreateFiles = true,
  t,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
  onDownload,
  onNewFolder,
  onNewFile,
}: {
  folder: NodeItem | null;
  favorite: boolean;
  canCreate: boolean;
  canCreateFiles?: boolean;
  t: (key: MessageKey) => string;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
  onDownload: (node: NodeItem) => void;
  onNewFolder: () => void;
  onNewFile: (ext: string) => void;
}): DropdownItem[] {
  const showFolder = Boolean(folder && !folder.home && folder.id !== "home" && folder.id !== "favorites" && folder.id !== "shared");
  const items: DropdownItem[] = [];
  if (showFolder && folder) {
    items.push(...driveNodeActionItems({
      node: folder,
      favorite,
      t,
      onEdit,
      onHistory,
      onDialog,
      onField,
      onFavorite,
      onDownload,
    }));
  }
  if (showFolder && canCreate) items.push({ id: "folder-sep", label: "", separator: true });
  if (canCreate) {
    items.push(...driveCreateActionItems({ t, files: canCreateFiles, onNewFolder, onNewFile }));
  }
  return items;
}
