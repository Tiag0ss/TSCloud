"use client";

import { Lock, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FavoriteStar } from "@/components/drive/FavoriteStar";
import { formatSize, formatWhen } from "@/components/drive/format";
import { NodeGlyph } from "@/components/drive/NodeGlyph";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { canEditFile } from "@/lib/preview";
import { useI18n } from "@/lib/i18n/provider";

function downloadNode(id: string) {
  const link = document.createElement("a");
  link.href = `/api/files/${id}?download=1`;
  link.click();
}

export function DriveListingRow({
  node,
  username,
  searchingAll,
  favorite,
  onOpen,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
}: {
  node: NodeItem;
  username: string;
  searchingAll: boolean;
  favorite: boolean;
  onOpen: (node: NodeItem) => void;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
}) {
  const { t, locale } = useI18n();
  const canWrite = node.access !== "read" && !node.root && !(!node.parentId && !node.name && node.kind === "folder" && !node.shared);
  const isOwner = !node.shared && node.access !== "read" && node.access !== "edit";
  const isDriveRoot = Boolean(node.root) || (!node.parentId && !node.name && node.kind === "folder" && !node.shared);
  const label = node.root || (!node.parentId && !node.name) ? t("root") : node.name;
  const owner = node.ownerName || username;

  return (
    <tr className="border-b last:border-0 hover:bg-muted/60">
      <td className="w-10 px-2 py-2.5">
        <FavoriteStar active={favorite} onToggle={() => onFavorite(node)} />
      </td>
      <td className="px-4 py-2.5">
        <button className="flex items-center gap-2 text-left" onClick={() => onOpen(node)}>
          <NodeGlyph node={node} />
          <span className="font-medium">{label}</span>
          {node.protected ? <Lock className="size-3.5 text-muted-foreground" /> : null}
        </button>
        <p className="mt-0.5 pl-8 text-xs text-muted-foreground sm:hidden">{owner}</p>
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
            <DropdownMenuItem onClick={() => onFavorite(node)}>
              {favorite ? t("removeFavorite") : t("addFavorite")}
            </DropdownMenuItem>
            {node.kind === "file" ? (
              <>
                {canEditFile(node) && canWrite ? (
                  <DropdownMenuItem onClick={() => onEdit(node)}>{t("edit")}</DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={() => downloadNode(node.id)}>{t("download")}</DropdownMenuItem>
                <DropdownMenuItem onClick={() => onHistory(node)}>{t("history")}</DropdownMenuItem>
              </>
            ) : null}
            {node.kind === "folder" && canWrite && !isDriveRoot ? (
              <DropdownMenuItem onClick={() => onDialog({ kind: "style", node })}>{t("customizeFolder")}</DropdownMenuItem>
            ) : null}
            {canWrite ? (
              <DropdownMenuItem onClick={() => { onField(node.name); onDialog({ kind: "rename", node }); }}>{t("rename")}</DropdownMenuItem>
            ) : null}
            {isOwner ? (
              <DropdownMenuItem onClick={() => { onField(""); onDialog({ kind: "share", node }); }}>{t("share")}</DropdownMenuItem>
            ) : null}
            {node.kind === "folder" && isOwner && !isDriveRoot ? (
              <DropdownMenuItem onClick={() => { onField(""); onDialog({ kind: "protect", node }); }}>{t("protect")}</DropdownMenuItem>
            ) : null}
            {canWrite && !isDriveRoot ? (
              <DropdownMenuItem variant="destructive" onClick={() => onDialog({ kind: "delete", node })}>{t("delete")}</DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </td>
    </tr>
  );
}
