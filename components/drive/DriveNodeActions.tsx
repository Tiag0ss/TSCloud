"use client";

import type { ComponentType, ReactNode } from "react";
import { downloadFile, downloadArchive } from "@/components/drive/download";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { canEditFile } from "@/lib/preview";
import { useI18n } from "@/lib/i18n/provider";

type ActionItem = ComponentType<{
  onClick?: () => void;
  variant?: "default" | "destructive";
  children?: ReactNode;
}>;

export function DriveNodeActions({
  node,
  favorite,
  Item,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
  onDownload,
}: {
  node: NodeItem;
  favorite: boolean;
  Item: ActionItem;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
  onDownload?: (node: NodeItem) => void;
}) {
  const { t } = useI18n();
  const canWrite = node.access !== "read" && !node.root && !(!node.parentId && !node.name && node.kind === "folder" && !node.shared);
  const isOwner = !node.shared && node.access !== "read" && node.access !== "edit";
  const isDriveRoot = Boolean(node.root) || (!node.parentId && !node.name && node.kind === "folder" && !node.shared);

  return (
    <>
      <Item onClick={() => onFavorite(node)}>
        {favorite ? t("removeFavorite") : t("addFavorite")}
      </Item>
      {node.kind === "file" ? (
        <>
          {canEditFile(node) && canWrite && !(node.sealed && /\.(docx|xlsx|pptx)$/i.test(node.name)) ? (
            <Item onClick={() => onEdit(node)}>{t("edit")}</Item>
          ) : null}
          <Item onClick={() => (onDownload ? onDownload(node) : downloadFile(node.id))}>{t("download")}</Item>
          <Item onClick={() => onHistory(node)}>{t("history")}</Item>
        </>
      ) : null}
      {node.kind === "folder" && !node.locked ? (
        <Item onClick={() => (onDownload ? onDownload(node) : void downloadArchive([node.id]))}>{t("download")}</Item>
      ) : null}
      {node.kind === "folder" && canWrite && !isDriveRoot ? (
        <Item onClick={() => onDialog({ kind: "style", node })}>{t("customizeFolder")}</Item>
      ) : null}
      {canWrite && !isDriveRoot ? (
        <Item onClick={() => onDialog({ kind: "move", node, nodes: [node] })}>{t("move")}</Item>
      ) : null}
      {canWrite ? (
        <Item onClick={() => { onField(node.name); onDialog({ kind: "rename", node }); }}>{t("rename")}</Item>
      ) : null}
      {isOwner && !node.protected && !node.sealed && !node.inVault ? (
        <Item onClick={() => { onField(""); onDialog({ kind: "share", node }); }}>{t("share")}</Item>
      ) : null}
      {node.kind === "folder" && isOwner && !isDriveRoot && !node.locked ? (
        <Item onClick={() => { onField(""); onDialog({ kind: "protect", node }); }}>
          {node.protected ? t("changeFolderPassword") : t("protect")}
        </Item>
      ) : null}
      {canWrite && !isDriveRoot ? (
        <Item variant="destructive" onClick={() => onDialog({ kind: "delete", node })}>{t("delete")}</Item>
      ) : null}
    </>
  );
}
