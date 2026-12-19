"use client";

import { Lock, MoreHorizontal } from "lucide-react";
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
import { DriveNodeActions } from "@/components/drive/DriveNodeActions";
import { FavoriteStar } from "@/components/drive/FavoriteStar";
import { FileThumb, isImageNode } from "@/components/drive/FileThumb";
import { formatSize, formatWhen } from "@/components/drive/format";
import { NodeGlyph } from "@/components/drive/NodeGlyph";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function DriveListingRow({
  node,
  username,
  searchingAll,
  favorite,
  selected,
  onToggle,
  onOpen,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
  onDownload,
}: {
  node: NodeItem;
  username: string;
  searchingAll: boolean;
  favorite: boolean;
  selected: boolean;
  onToggle: (node: NodeItem) => void;
  onOpen: (node: NodeItem) => void;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
  onDownload: (node: NodeItem) => void;
}) {
  const { t, locale } = useI18n();
  const label = node.root || (!node.parentId && !node.name) ? t("root") : node.name;
  const owner = node.ownerName || username;
  const actions = {
    node,
    favorite,
    onEdit,
    onHistory,
    onDialog,
    onField,
    onFavorite,
    onDownload,
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={<tr className="border-b last:border-0 hover:bg-muted/60" />}
        onContextMenu={(event) => event.stopPropagation()}
      >
        <td className="w-10 px-2 py-2.5">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={selected}
            aria-label={t("selectItem")}
            onClick={(event) => event.stopPropagation()}
            onChange={() => onToggle(node)}
          />
        </td>
        <td className="w-10 px-2 py-2.5">
          <FavoriteStar active={favorite} onToggle={() => onFavorite(node)} />
        </td>
        <td className="px-4 py-2.5">
          <button className="flex items-center gap-2 text-left" onClick={() => onOpen(node)}>
            <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded bg-muted/70">
              {isImageNode(node) ? <FileThumb node={node} /> : <NodeGlyph node={node} />}
            </span>
            <span className="font-medium">{label}</span>
            {node.protected ? <Lock className="size-3.5 text-muted-foreground" /> : null}
          </button>
          <p className="mt-0.5 pl-10 text-xs text-muted-foreground sm:hidden">{owner}</p>
        </td>
        {searchingAll ? (
          <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{node.path || t("root")}</td>
        ) : null}
        <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{owner}</td>
        <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{formatWhen(node.updatedAt, locale)}</td>
        <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">{node.kind === "file" ? formatSize(node.size) : "—"}</td>
        <td className="px-4 py-2.5 text-right">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" aria-label={t("actions")} />}>
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DriveNodeActions {...actions} Item={DropdownMenuItem} />
            </DropdownMenuContent>
          </DropdownMenu>
        </td>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <DriveNodeActions {...actions} Item={ContextMenuItem} />
      </ContextMenuContent>
    </ContextMenu>
  );
}
