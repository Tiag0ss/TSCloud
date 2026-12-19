"use client";

import { useMemo, useState } from "react";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { DriveFolderMenu } from "@/components/drive/DriveFolderMenu";
import { DriveListingTable } from "@/components/drive/DriveListingTable";
import { sortNodes, type SortDir, type SortKey } from "@/components/drive/sort";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function DriveListing({
  username,
  dragging,
  searching,
  searchingAll,
  favoritesView = false,
  sharedView = false,
  folder,
  visible,
  onOpen,
  onEdit,
  onHistory,
  onDialog,
  onField,
  favoriteIds,
  selectedIds,
  onFavorite,
  onDownload,
  onToggle,
  onToggleAll,
  onNewFolder,
  onNewFile,
}: {
  username: string;
  dragging: boolean;
  searching: boolean;
  searchingAll: boolean;
  favoritesView?: boolean;
  sharedView?: boolean;
  folder: NodeItem | null;
  visible: NodeItem[];
  onOpen: (node: NodeItem) => void;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  favoriteIds: Set<string>;
  selectedIds: Set<string>;
  onFavorite: (node: NodeItem) => void;
  onDownload: (node: NodeItem) => void;
  onToggle: (node: NodeItem) => void;
  onToggleAll: () => void;
  onNewFolder: () => void;
  onNewFile: (ext: string) => void;
}) {
  const { t } = useI18n();
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const rows = useMemo(
    () => sortNodes(visible, sortKey === "location" && !searchingAll ? "name" : sortKey, sortDir, username, t("root")),
    [visible, sortKey, sortDir, searchingAll, username, t],
  );
  const canCreate = Boolean(
    folder &&
    !folder.locked &&
    folder.access !== "read" &&
    !favoritesView &&
    !sharedView &&
    !searchingAll,
  );
  const canCreateFiles = canCreate && !folder?.home && folder?.id !== "home";
  const showFolderMenu = Boolean(
    canCreate || (!searchingAll && folder && !folder.home && folder.id !== "home" && folder.id !== "favorites" && folder.id !== "shared"),
  );

  function onSort(column: SortKey) {
    if (sortKey === column) setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    else {
      setSortKey(column);
      setSortDir("asc");
    }
  }

  const body = (
    <>
      {dragging ? <p className="border-b px-4 py-2 text-sm text-muted-foreground">{t("dropHint")}</p> : null}
      {searching ? (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        </div>
      ) : folder?.locked && !searchingAll ? (
        <div className="flex flex-col items-start gap-3 px-5 py-10">
          <Lock className="size-5 text-muted-foreground" />
          <p>{t("locked")}</p>
          <Button onClick={() => onDialog({ kind: "unlock", node: folder })}>{t("unlock")}</Button>
        </div>
      ) : visible.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="font-medium">{searchingAll ? t("noResults") : favoritesView ? t("favoritesEmpty") : sharedView ? t("sharedEmpty") : t("empty")}</p>
          {!searchingAll && !favoritesView && !sharedView ? <p className="mt-1 text-sm text-muted-foreground">{folder?.home || folder?.id === "home" ? t("emptyRootHint") : t("emptyHint")}</p> : null}
        </div>
      ) : (
        <DriveListingTable
          username={username}
          searchingAll={searchingAll}
          rows={rows}
          sortKey={sortKey}
          sortDir={sortDir}
          favoriteIds={favoriteIds}
          selectedIds={selectedIds}
          onToggle={onToggle}
          onToggleAll={onToggleAll}
          onSort={onSort}
          onOpen={onOpen}
          onEdit={onEdit}
          onHistory={onHistory}
          onDialog={onDialog}
          onField={onField}
          onFavorite={onFavorite}
          onDownload={onDownload}
        />
      )}
    </>
  );

  const cardClass = `mx-4 mb-4 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-card md:mx-6 ${dragging ? "ring-2 ring-primary" : ""}`;

  if (!showFolderMenu) {
    return <div className={cardClass}>{body}</div>;
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger render={<div className={cardClass} />}>
        {body}
      </ContextMenuTrigger>
      <ContextMenuContent>
        <DriveFolderMenu
          folder={folder}
          favorite={Boolean(folder && favoriteIds.has(folder.id))}
          canCreate={canCreate}
          canCreateFiles={canCreateFiles}
          onEdit={onEdit}
          onHistory={onHistory}
          onDialog={onDialog}
          onField={onField}
          onFavorite={onFavorite}
          onDownload={onDownload}
          onNewFolder={onNewFolder}
          onNewFile={onNewFile}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}
