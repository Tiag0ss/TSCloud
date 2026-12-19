"use client";

import { useEffect, useState } from "react";
import { AdminPanel } from "@/app/admin/_components/AdminPanel";
import { DeveloperApps } from "@/app/developers/_components/DeveloperApps";
import { ActivityPanel } from "@/components/ActivityPanel";
import { FilePreview } from "@/components/FilePreview";
import { DriveDialogs } from "@/components/drive/DriveDialogs";
import { DriveHeader } from "@/components/drive/DriveHeader";
import { DriveListing } from "@/components/drive/DriveListing";
import { DriveSidebar } from "@/components/drive/DriveSidebar";
import { downloadNodes } from "@/components/drive/download";
import { DriveToolbar } from "@/components/drive/DriveToolbar";
import { TextEditorOverlay } from "@/components/drive/TextEditorOverlay";
import { useDrive } from "@/hooks/useDrive";
import { useI18n } from "@/lib/i18n/provider";

export function DriveApp({
  username,
  isAdmin = false,
  onLogout,
}: {
  username: string;
  isAdmin?: boolean;
  onLogout: () => void;
}) {
  const drive = useDrive();
  const { t } = useI18n();
  const adminView = isAdmin && drive.folderId === "admin";
  const activityView = drive.folderId === "activity";
  const developersView = drive.folderId === "developers";
  const panelView = adminView || activityView || developersView;
  const openHome = drive.openHome;
  const selectionKey = `${drive.folderId ?? ""}:${drive.query}`;
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>({ key: selectionKey, ids: new Set() });
  const selectedIds = selection.key === selectionKey ? selection.ids : new Set<string>();
  const readOnly = drive.folder?.access === "read" || drive.folderId === "favorites" || drive.folderId === "shared";
  const canDownloadFolder = Boolean(
    drive.folder &&
    !drive.folder.home &&
    drive.folderId !== "home" &&
    drive.folderId !== "favorites" &&
    drive.folderId !== "shared" &&
    !drive.folder.locked,
  );

  function toggleSelected(node: { id: string }) {
    setSelection((current) => {
      const next = current.key === selectionKey ? new Set(current.ids) : new Set<string>();
      if (next.has(node.id)) next.delete(node.id);
      else next.add(node.id);
      return { key: selectionKey, ids: next };
    });
  }

  function toggleAllSelected() {
    setSelection((current) => {
      const selected = current.key === selectionKey ? current.ids : new Set<string>();
      if (drive.visible.length > 0 && drive.visible.every((node) => selected.has(node.id))) {
        return { key: selectionKey, ids: new Set() };
      }
      return { key: selectionKey, ids: new Set(drive.visible.map((node) => node.id)) };
    });
  }

  async function downloadCurrent(nodes: { id: string; kind: "folder" | "file" }[]) {
    const ok = await downloadNodes(nodes);
    if (!ok) drive.setStatus(t("error"));
  }

  useEffect(() => {
    if (drive.folderId === "admin" && !isAdmin) void openHome();
  }, [drive.folderId, isAdmin, openHome]);

  return (
    <div
      className={`flex bg-background ${activityView ? "h-dvh overflow-hidden" : "min-h-screen"}`}
      onDragOver={(event) => {
        event.preventDefault();
        if (panelView || drive.folder?.home || drive.folderId === "home") return;
        drive.setDragging(true);
      }}
      onDragLeave={() => drive.setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        drive.setDragging(false);
        if (panelView || drive.folder?.access === "read" || drive.folder?.home || drive.folderId === "home") return;
        void drive.uploadFiles(event.dataTransfer.files);
      }}
    >
      <DriveSidebar
        username={username}
        isAdmin={isAdmin}
        onLogout={onLogout}
        navOpen={drive.navOpen}
        tree={drive.tree}
        extraRoots={drive.extraRoots}
        favoriteIds={drive.favoriteIds}
        folderId={drive.folderId}
        expanded={drive.expanded}
        onClose={() => drive.setNavOpen(false)}
        onToggle={drive.toggleFolder}
        onOpen={(node) => void drive.openTreeFolder(node)}
        onAction={drive.runTreeAction}
        onNewRootFolder={() => {
          drive.setField("");
          drive.setDialog({ kind: "folder", parentId: "home" });
        }}
        onOpenFavorites={() => void drive.openFavorites()}
        onOpenShared={() => void drive.openShared()}
        onOpenAdmin={isAdmin ? () => void drive.openAdmin() : undefined}
        onOpenActivity={() => void drive.openActivity()}
        onOpenDevelopers={() => void drive.openDevelopers()}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <DriveHeader
          username={username}
          isAdmin={isAdmin}
          onLogout={onLogout}
          onAdmin={isAdmin ? () => void drive.openAdmin() : undefined}
          onActivity={() => void drive.openActivity()}
          onDevelopers={() => void drive.openDevelopers()}
          crumbs={drive.crumbs}
          query={drive.query}
          onQuery={drive.setQuery}
          onOpenNav={() => drive.setNavOpen(true)}
          onGoTo={(index) => void drive.goTo(index)}
          hideSearch={panelView}
        />
        {adminView ? (
          <AdminPanel username={username} />
        ) : activityView ? (
          <ActivityPanel />
        ) : developersView ? (
          <DeveloperApps />
        ) : (
          <>
            <DriveToolbar
              busy={drive.busy}
              readOnly={readOnly}
              foldersOnly={Boolean(drive.folder?.home || drive.folderId === "home")}
              selectedCount={selectedIds.size}
              canDownloadFolder={canDownloadFolder}
              onNewFolder={() => { drive.setField(""); drive.setDialog({ kind: "folder" }); }}
              onNewFile={(ext) => { drive.setField(""); drive.setStatus(""); drive.setDialog({ kind: "file", ext }); }}
              onUpload={(files) => void drive.uploadFiles(files)}
              onDownloadFolder={() => drive.folder && void downloadCurrent([drive.folder])}
              onDownloadSelected={() => void downloadCurrent(drive.visible.filter((node) => selectedIds.has(node.id)))}
            />
            {drive.status ? <p className="px-4 pb-2 text-sm text-destructive md:px-6">{drive.status}</p> : null}
            <DriveListing
              username={username}
              dragging={drive.dragging}
              searching={drive.searching}
              searchingAll={drive.searchingAll}
              favoritesView={drive.folderId === "favorites"}
              sharedView={drive.folderId === "shared"}
              folder={drive.folder}
              visible={drive.visible}
              onOpen={(node) => void drive.openNode(node)}
              onEdit={(node) => void drive.startEdit(node)}
              onHistory={drive.setHistoryNode}
              onDialog={drive.setDialog}
              onField={drive.setField}
              favoriteIds={drive.favoriteIds}
              selectedIds={selectedIds}
              onFavorite={(node) => void drive.toggleFavorite(node)}
              onDownload={(node) => void downloadCurrent([node])}
              onToggle={toggleSelected}
              onToggleAll={toggleAllSelected}
              onNewFolder={() => { drive.setField(""); drive.setDialog({ kind: "folder" }); }}
              onNewFile={(ext) => { drive.setField(""); drive.setStatus(""); drive.setDialog({ kind: "file", ext }); }}
            />
          </>
        )}
      </div>
      <DriveDialogs
        dialog={drive.dialog}
        field={drive.field}
        status={drive.status}
        folder={drive.folder}
        folderId={drive.folderId}
        tree={drive.tree}
        extraRoots={drive.extraRoots}
        sharedTrees={drive.sharedTrees}
        historyNode={drive.historyNode}
        onField={drive.setField}
        onStatus={drive.setStatus}
        onDialog={drive.setDialog}
        onHistory={drive.setHistoryNode}
        onCreateFolder={drive.createFolder}
        onCreateFile={drive.createFile}
        onLoad={drive.load}
        onAfterMutation={drive.afterFolderMutation}
        onTree={drive.setTree}
        onStack={drive.setStack}
        onNav={drive.setNavOpen}
      />
      {drive.preview && !drive.editor ? (
        <FilePreview key={drive.preview.id} node={drive.preview} onClose={() => drive.setPreview(null)} onEdit={() => void drive.startEdit(drive.preview!)} />
      ) : null}
      {drive.editor ? (
        <TextEditorOverlay
          node={drive.editor.node}
          text={drive.editor.text}
          onChange={(text) => drive.setEditor({ ...drive.editor!, text })}
          onCancel={() => { drive.setPreview(drive.editor!.node); drive.setEditor(null); }}
          onSave={() => void drive.saveEditor()}
        />
      ) : null}
    </div>
  );
}
