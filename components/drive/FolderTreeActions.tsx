import type { DropdownItem } from "@tiag0ss/tsui";
import type { FolderTreeAction, FolderTreeNode } from "@/components/FolderTree";
import type { MessageKey } from "@/lib/i18n/messages";

export function folderTreeActionItems({
  node,
  starred,
  t,
  onAction,
}: {
  node: FolderTreeNode;
  starred: boolean;
  t: (key: MessageKey) => string;
  onAction: (action: FolderTreeAction, node: FolderTreeNode) => void;
}): DropdownItem[] {
  const isDriveRoot = !node.grantRoot && !node.parentId && !node.name;
  const isRoot = isDriveRoot || Boolean(node.grantRoot);
  const canMutate = !node.shared || node.permission === "edit";
  const ownerActions = !node.shared;
  const items: DropdownItem[] = [
    {
      id: "favorite",
      label: starred ? t("removeFavorite") : t("addFavorite"),
      onClick: () => onAction("favorite", node),
    },
  ];
  if (!node.locked) {
    items.push({ id: "download", label: t("download"), onClick: () => onAction("download", node) });
  }
  if (!isRoot && canMutate) {
    items.push({ id: "style", label: t("customizeFolder"), onClick: () => onAction("style", node) });
    items.push({ id: "move", label: t("move"), onClick: () => onAction("move", node) });
    items.push({ id: "rename", label: t("rename"), onClick: () => onAction("rename", node) });
  }
  if (ownerActions && !node.protected && !node.inVault) {
    items.push({ id: "share", label: t("share"), onClick: () => onAction("share", node) });
  }
  if (!isRoot && ownerActions && !node.locked) {
    items.push({
      id: "protect",
      label: node.protected ? t("changeFolderPassword") : t("protect"),
      onClick: () => onAction("protect", node),
    });
  }
  if (!isRoot && canMutate) {
    items.push({ id: "delete", label: t("delete"), onClick: () => onAction("delete", node) });
  }
  return items;
}
