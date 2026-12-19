"use client";

import { ChevronRight, Lock, MoreHorizontal } from "lucide-react";
import { hasNodeDrag, readNodeDrag } from "@/components/drive/nodeDrag";
import { NodeGlyph } from "@/components/drive/NodeGlyph";
import { FolderTreeActions } from "@/components/drive/FolderTreeActions";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/provider";
import type { FolderTreeAction, FolderTreeNode } from "@/components/FolderTree";

export function FolderTreeItem({
  node,
  depth,
  currentId,
  expanded,
  onToggle,
  onOpen,
  onAction,
  favoriteIds,
  onMoveInto,
  onDropFiles,
}: {
  node: FolderTreeNode;
  depth: number;
  currentId: string | null;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onOpen: (node: FolderTreeNode) => void;
  onAction: (action: FolderTreeAction, node: FolderTreeNode) => void;
  favoriteIds?: Set<string>;
  onMoveInto?: (ids: string[], folderId: string) => void;
  onDropFiles?: (files: FileList, folderId: string) => void;
}) {
  const { t } = useI18n();
  const open = expanded.has(node.id);
  const hasChildren = node.children.length > 0;
  const active = currentId === node.id;
  const isDriveRoot = !node.grantRoot && !node.parentId && !node.name;
  const label = node.grantRoot || !isDriveRoot ? node.name : t("root");
  const starred = Boolean(favoriteIds?.has(node.id));

  return (
    <div>
      <ContextMenu>
        <ContextMenuTrigger
          render={
            <div
              className={`group flex items-center rounded-lg ${active ? "bg-accent font-medium" : "hover:bg-muted"}`}
              style={{ paddingLeft: 4 + depth * 12 }}
              onDragOver={(event) => {
                if (node.locked || (node.shared && node.permission === "read")) return;
                if (hasNodeDrag(event) || event.dataTransfer.types.includes("Files")) {
                  event.preventDefault();
                }
              }}
              onDrop={(event) => {
                if (node.locked || (node.shared && node.permission === "read")) return;
                event.preventDefault();
                event.stopPropagation();
                const ids = readNodeDrag(event);
                if (ids.length > 0) {
                  onMoveInto?.(ids, node.id);
                  return;
                }
                if (event.dataTransfer.files.length > 0) onDropFiles?.(event.dataTransfer.files, node.id);
              }}
            />
          }
        >
          <button
            type="button"
            className="flex size-7 shrink-0 items-center justify-center text-muted-foreground"
            aria-label={open ? t("collapse") : t("expand")}
            onClick={() => onToggle(node.id)}
            disabled={!hasChildren && !node.locked}
          >
            {hasChildren || node.locked ? (
              <ChevronRight className={`size-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
            ) : (
              <span className="size-3.5" />
            )}
          </button>
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pr-1 text-left text-sm"
            onClick={() => onOpen(node)}
          >
            <NodeGlyph node={{ kind: "folder", name: node.name, color: node.color, icon: node.icon }} />
            <span className="truncate">{label}</span>
            {node.protected ? <Lock className="size-3.5 shrink-0 text-muted-foreground" /> : null}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="mr-0.5 opacity-70 group-hover:opacity-100"
                  aria-label={t("actions")}
                />
              }
            >
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <FolderTreeActions node={node} starred={starred} Item={DropdownMenuItem} onAction={onAction} />
            </DropdownMenuContent>
          </DropdownMenu>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <FolderTreeActions node={node} starred={starred} Item={ContextMenuItem} onAction={onAction} />
        </ContextMenuContent>
      </ContextMenu>
      {open
        ? node.children.map((child) => (
            <FolderTreeItem
              key={child.id}
              node={child}
              depth={depth + 1}
              currentId={currentId}
              expanded={expanded}
              onToggle={onToggle}
              onOpen={onOpen}
              onAction={onAction}
              favoriteIds={favoriteIds}
              onMoveInto={onMoveInto}
              onDropFiles={onDropFiles}
            />
          ))
        : null}
    </div>
  );
}
