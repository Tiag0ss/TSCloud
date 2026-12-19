"use client";

import {
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/ui/context-menu";
import { DriveCreateActions } from "@/components/drive/DriveCreateActions";
import { DriveNodeActions } from "@/components/drive/DriveNodeActions";
import type { DriveDialog, NodeItem } from "@/components/drive/types";

export function DriveFolderMenu({
  folder,
  favorite,
  canCreate,
  canCreateFiles = true,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
  onDownload,
  onNewFolder,
  onNewFile,
}: {
  folder: NodeItem | null;
  favorite: boolean;
  canCreate: boolean;
  canCreateFiles?: boolean;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
  onDownload: (node: NodeItem) => void;
  onNewFolder: () => void;
  onNewFile: (ext: string) => void;
}) {
  const showFolder = Boolean(folder && !folder.home && folder.id !== "home" && folder.id !== "favorites" && folder.id !== "shared");
  return (
    <>
      {showFolder && folder ? (
        <DriveNodeActions
          node={folder}
          favorite={favorite}
          Item={ContextMenuItem}
          onEdit={onEdit}
          onHistory={onHistory}
          onDialog={onDialog}
          onField={onField}
          onFavorite={onFavorite}
          onDownload={onDownload}
        />
      ) : null}
      {showFolder && canCreate ? <ContextMenuSeparator /> : null}
      {canCreate ? (
        <DriveCreateActions Item={ContextMenuItem} files={canCreateFiles} onNewFolder={onNewFolder} onNewFile={onNewFile} />
      ) : null}
    </>
  );
}
