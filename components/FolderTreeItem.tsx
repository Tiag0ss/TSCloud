"use client";

import { ChevronRight, Lock, MoreHorizontal } from "lucide-react";
import { NodeGlyph } from "@/components/drive/NodeGlyph";
import { Button } from "@/components/ui/button";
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
}: {
  node: FolderTreeNode;
  depth: number;
  currentId: string | null;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onOpen: (node: FolderTreeNode) => void;
  onAction: (action: FolderTreeAction, node: FolderTreeNode) => void;
  favoriteIds?: Set<string>;
}) {
  const { t } = useI18n();
  const open = expanded.has(node.id);
  const hasChildren = node.children.length > 0;
  const active = currentId === node.id;
  const isDriveRoot = !node.grantRoot && !node.parentId && !node.name;
  const label = node.grantRoot || !isDriveRoot ? node.name : t("root");
  const isRoot = isDriveRoot || Boolean(node.grantRoot);
  const canMutate = !node.shared || node.permission === "edit";
  const ownerActions = !node.shared;
  const starred = Boolean(favoriteIds?.has(node.id));

  return (
    <div>
      <div
        className={`group flex items-center rounded-lg ${active ? "bg-accent font-medium" : "hover:bg-muted"}`}
        style={{ paddingLeft: 4 + depth * 12 }}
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
            <DropdownMenuItem onClick={() => onAction("favorite", node)}>
              {starred ? t("removeFavorite") : t("addFavorite")}
            </DropdownMenuItem>
            {isRoot || !canMutate ? null : (
              <DropdownMenuItem onClick={() => onAction("style", node)}>{t("customizeFolder")}</DropdownMenuItem>
            )}
            {isRoot || !canMutate ? null : (
              <DropdownMenuItem onClick={() => onAction("rename", node)}>{t("rename")}</DropdownMenuItem>
            )}
            {ownerActions ? (
              <DropdownMenuItem onClick={() => onAction("share", node)}>{t("share")}</DropdownMenuItem>
            ) : null}
            {isRoot || !ownerActions ? null : (
              <DropdownMenuItem onClick={() => onAction("protect", node)}>{t("protect")}</DropdownMenuItem>
            )}
            {isRoot || !canMutate ? null : (
              <DropdownMenuItem variant="destructive" onClick={() => onAction("delete", node)}>
                {t("delete")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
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
            />
          ))
        : null}
    </div>
  );
}
