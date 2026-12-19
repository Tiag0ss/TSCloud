"use client";

import type { ComponentType, ReactNode } from "react";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { canEditFile } from "@/lib/preview";
import { useI18n } from "@/lib/i18n/provider";

type ActionItem = ComponentType<{
  onClick?: () => void;
  variant?: "default" | "destructive";
  children?: ReactNode;
}>;

function downloadNode(id: string) {
  const link = document.createElement("a");
  link.href = `/api/files/${id}?download=1`;
  link.click();
}

export function DriveNodeActions({
  node,
  favorite,
  Item,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
}: {
  node: NodeItem;
  favorite: boolean;
  Item: ActionItem;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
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
          {canEditFile(node) && canWrite ? (
            <Item onClick={() => onEdit(node)}>{t("edit")}</Item>
          ) : null}
          <Item onClick={() => downloadNode(node.id)}>{t("download")}</Item>
          <Item onClick={() => onHistory(node)}>{t("history")}</Item>
        </>
      ) : null}
      {node.kind === "folder" && canWrite && !isDriveRoot ? (
        <Item onClick={() => onDialog({ kind: "style", node })}>{t("customizeFolder")}</Item>
      ) : null}
      {canWrite ? (
        <Item onClick={() => { onField(node.name); onDialog({ kind: "rename", node }); }}>{t("rename")}</Item>
      ) : null}
      {isOwner ? (
        <Item onClick={() => { onField(""); onDialog({ kind: "share", node }); }}>{t("share")}</Item>
      ) : null}
      {node.kind === "folder" && isOwner && !isDriveRoot ? (
        <Item onClick={() => { onField(""); onDialog({ kind: "protect", node }); }}>{t("protect")}</Item>
      ) : null}
      {canWrite && !isDriveRoot ? (
        <Item variant="destructive" onClick={() => onDialog({ kind: "delete", node })}>{t("delete")}</Item>
      ) : null}
    </>
  );
}
