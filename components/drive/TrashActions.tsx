"use client";

import type { ComponentType, ReactNode } from "react";
import type { NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

type ActionItem = ComponentType<{
  onClick?: () => void;
  variant?: "default" | "destructive";
  children?: ReactNode;
}>;

export function TrashActions({
  node,
  Item,
  onRestore,
  onPurge,
}: {
  node: NodeItem;
  Item: ActionItem;
  onRestore: (node: NodeItem) => void;
  onPurge: (node: NodeItem) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <Item onClick={() => onRestore(node)}>{t("restoreItem")}</Item>
      <Item variant="destructive" onClick={() => onPurge(node)}>{t("deleteForever")}</Item>
    </>
  );
}
