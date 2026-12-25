import type { DropdownItem } from "@tiag0ss/tsui";
import type { NodeItem } from "@/components/drive/types";
import type { MessageKey } from "@/lib/i18n/messages";

export function trashActionItems({
  node,
  t,
  onRestore,
  onPurge,
}: {
  node: NodeItem;
  t: (key: MessageKey) => string;
  onRestore: (node: NodeItem) => void;
  onPurge: (node: NodeItem) => void;
}): DropdownItem[] {
  return [
    { id: "restore", label: t("restoreItem"), onClick: () => onRestore(node) },
    { id: "purge", label: t("deleteForever"), onClick: () => onPurge(node) },
  ];
}
