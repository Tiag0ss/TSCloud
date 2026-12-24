"use client";

import { FolderTreeItem } from "@/components/FolderTreeItem";

export type FolderTreeNode = {
  id: string;
  parentId: string | null;
  name: string;
  locked: boolean;
  protected: boolean;
  inVault?: boolean;
  nameSealed?: boolean;
  nameEnc?: string | null;
  color?: string | null;
  icon?: string | null;
  shared?: boolean;
  grantRoot?: boolean;
  permission?: "owner" | "read" | "edit";
  ownerName?: string;
  size?: number;
  children: FolderTreeNode[];
};

export type FolderTreeAction = "rename" | "share" | "protect" | "delete" | "favorite" | "style" | "download" | "move";

export function isFolderTreeNode(value: unknown): value is FolderTreeNode {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const node = value as Record<string, unknown>;
  return typeof node.id === "string" && Array.isArray(node.children);
}

export function findFolderPath(node: FolderTreeNode | null, id: string, trail: FolderTreeNode[] = []): FolderTreeNode[] | null {
  if (!node) return null;
  const next = [...trail, node];
  if (node.id === id) return next;
  for (const child of node.children) {
    const found = findFolderPath(child, id, next);
    if (found) return found;
  }
  return null;
}

export function findAnyFolderPath(tree: FolderTreeNode | null, shared: FolderTreeNode[], id: string, extraRoots: FolderTreeNode[] = []) {
  return (
    findFolderPath(tree, id) ??
    extraRoots.map((item) => findFolderPath(item, id)).find((path) => path) ??
    shared.map((item) => findFolderPath(item, id)).find((path) => path) ??
    null
  );
}

export function FolderTree({
  tree,
  currentId,
  expanded,
  onToggle,
  onOpen,
  onAction,
  favoriteIds,
  onMoveInto,
  onDropFiles,
}: {
  tree: FolderTreeNode | null;
  currentId: string | null;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onOpen: (node: FolderTreeNode) => void;
  onAction: (action: FolderTreeAction, node: FolderTreeNode) => void;
  favoriteIds?: Set<string>;
  onMoveInto?: (ids: string[], folderId: string) => void;
  onDropFiles?: (files: FileList, folderId: string) => void;
}) {
  if (!tree) return null;
  return (
    <FolderTreeItem
      node={tree}
      depth={0}
      currentId={currentId}
      expanded={expanded}
      onToggle={onToggle}
      onOpen={onOpen}
      onAction={onAction}
      favoriteIds={favoriteIds}
      onMoveInto={onMoveInto}
      onDropFiles={onDropFiles}
    />
  );
}
