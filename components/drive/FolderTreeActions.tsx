"use client";

import type { ComponentType, ReactNode } from "react";
import type { FolderTreeAction, FolderTreeNode } from "@/components/FolderTree";
import { useI18n } from "@/lib/i18n/provider";

type ActionItem = ComponentType<{
  onClick?: () => void;
  variant?: "default" | "destructive";
  children?: ReactNode;
}>;

export function FolderTreeActions({
  node,
  starred,
  Item,
  onAction,
}: {
  node: FolderTreeNode;
  starred: boolean;
  Item: ActionItem;
  onAction: (action: FolderTreeAction, node: FolderTreeNode) => void;
}) {
  const { t } = useI18n();
  const isDriveRoot = !node.grantRoot && !node.parentId && !node.name;
  const isRoot = isDriveRoot || Boolean(node.grantRoot);
  const canMutate = !node.shared || node.permission === "edit";
  const ownerActions = !node.shared;

  return (
    <>
      <Item onClick={() => onAction("favorite", node)}>
        {starred ? t("removeFavorite") : t("addFavorite")}
      </Item>
      {node.locked ? null : (
        <Item onClick={() => onAction("download", node)}>{t("download")}</Item>
      )}
      {isRoot || !canMutate ? null : (
        <Item onClick={() => onAction("style", node)}>{t("customizeFolder")}</Item>
      )}
      {isRoot || !canMutate ? null : (
        <Item onClick={() => onAction("move", node)}>{t("move")}</Item>
      )}
      {isRoot || !canMutate ? null : (
        <Item onClick={() => onAction("rename", node)}>{t("rename")}</Item>
      )}
      {ownerActions && !node.protected && !node.inVault ? (
        <Item onClick={() => onAction("share", node)}>{t("share")}</Item>
      ) : null}
      {isRoot || !ownerActions || node.locked ? null : (
        <Item onClick={() => onAction("protect", node)}>
          {node.protected ? t("changeFolderPassword") : t("protect")}
        </Item>
      )}
      {isRoot || !canMutate ? null : (
        <Item variant="destructive" onClick={() => onAction("delete", node)}>
          {t("delete")}
        </Item>
      )}
    </>
  );
}
