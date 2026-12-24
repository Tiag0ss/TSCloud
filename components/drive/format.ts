import type { FolderTreeNode } from "@/components/FolderTree";
import type { NodeItem } from "@/components/drive/types";

export function formatSize(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  if (size < 1024 * 1024 * 1024 * 1024) return `${(size / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  return `${(size / (1024 * 1024 * 1024 * 1024)).toFixed(1)} TB`;
}

export function formatWhen(value: string, locale: string) {
  const tag = locale === "pt" ? "pt-PT" : locale;
  return new Intl.DateTimeFormat(tag, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function treeNodeToItem(node: FolderTreeNode): NodeItem {
  return {
    id: node.id,
    parentId: node.parentId,
    kind: "folder",
    name: node.name,
    mime: "inode/directory",
    size: node.size ?? 0,
    version: 1,
    updatedAt: new Date().toISOString(),
    locked: node.locked,
    protected: node.protected,
    inVault: Boolean(node.inVault || node.protected),
    color: node.color ?? null,
    icon: node.icon ?? null,
    access: node.permission === "read" || node.permission === "edit" ? node.permission : "owner",
    shared: node.shared,
    ownerName: node.ownerName ?? null,
  };
}
