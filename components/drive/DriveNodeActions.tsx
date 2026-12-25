import type { DropdownItem } from "@tiag0ss/tsui";
import { downloadFile, downloadArchive } from "@/components/drive/download";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { canEditFile } from "@/lib/preview";
import type { MessageKey } from "@/lib/i18n/messages";

export function driveNodeActionItems({
  node,
  favorite,
  t,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
  onDownload,
}: {
  node: NodeItem;
  favorite: boolean;
  t: (key: MessageKey) => string;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
  onDownload?: (node: NodeItem) => void;
}): DropdownItem[] {
  const canWrite = node.access !== "read" && !node.root && !(!node.parentId && !node.name && node.kind === "folder" && !node.shared);
  const isOwner = !node.shared && node.access !== "read" && node.access !== "edit";
  const isDriveRoot = Boolean(node.root) || (!node.parentId && !node.name && node.kind === "folder" && !node.shared);
  const items: DropdownItem[] = [
    {
      id: "favorite",
      label: favorite ? t("removeFavorite") : t("addFavorite"),
      onClick: () => onFavorite(node),
    },
  ];

  if (node.kind === "file") {
    if (canEditFile(node) && canWrite && !(node.sealed && /\.(docx|xlsx|pptx)$/i.test(node.name))) {
      items.push({ id: "edit", label: t("edit"), onClick: () => onEdit(node) });
    }
    items.push({
      id: "download",
      label: t("download"),
      onClick: () => (onDownload ? onDownload(node) : downloadFile(node.id)),
    });
    items.push({ id: "history", label: t("history"), onClick: () => onHistory(node) });
  }
  if (node.kind === "folder" && !node.locked) {
    items.push({
      id: "download-folder",
      label: t("download"),
      onClick: () => (onDownload ? onDownload(node) : void downloadArchive([node.id])),
    });
  }
  if (node.kind === "folder" && canWrite && !isDriveRoot) {
    items.push({ id: "style", label: t("customizeFolder"), onClick: () => onDialog({ kind: "style", node }) });
  }
  if (canWrite && !isDriveRoot) {
    items.push({ id: "move", label: t("move"), onClick: () => onDialog({ kind: "move", node, nodes: [node] }) });
  }
  if (canWrite) {
    items.push({
      id: "rename",
      label: t("rename"),
      onClick: () => {
        onField(node.name);
        onDialog({ kind: "rename", node });
      },
    });
  }
  if (isOwner && !node.protected && !node.sealed && !node.inVault) {
    items.push({
      id: "share",
      label: t("share"),
      onClick: () => {
        onField("");
        onDialog({ kind: "share", node });
      },
    });
  }
  if (node.kind === "folder" && isOwner && !isDriveRoot && !node.locked) {
    items.push({
      id: "protect",
      label: node.protected ? t("changeFolderPassword") : t("protect"),
      onClick: () => {
        onField("");
        onDialog({ kind: "protect", node });
      },
    });
  }
  if (canWrite && !isDriveRoot) {
    items.push({ id: "delete", label: t("delete"), onClick: () => onDialog({ kind: "delete", node }) });
  }
  return items;
}
