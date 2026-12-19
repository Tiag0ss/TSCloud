"use client";

import { FilePreview } from "@/components/FilePreview";
import { DriveDialogs } from "@/components/drive/DriveDialogs";
import { DriveHeader } from "@/components/drive/DriveHeader";
import { DriveListing } from "@/components/drive/DriveListing";
import { DriveSidebar } from "@/components/drive/DriveSidebar";
import { DriveToolbar } from "@/components/drive/DriveToolbar";
import { TextEditorOverlay } from "@/components/drive/TextEditorOverlay";
import { useDrive } from "@/hooks/useDrive";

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

  return (
    <div
      className="flex min-h-screen bg-background"
      onDragOver={(event) => {
        event.preventDefault();
        drive.setDragging(true);
      }}
      onDragLeave={() => drive.setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        drive.setDragging(false);
        if (drive.folder?.access === "read") return;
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
        sharedTrees={drive.sharedTrees}
        sharedFiles={drive.sharedFiles}
        favoriteIds={drive.favoriteIds}
        folderId={drive.folderId}
        expanded={drive.expanded}
        onClose={() => drive.setNavOpen(false)}
        onToggle={drive.toggleFolder}
        onOpen={(node) => void drive.openTreeFolder(node)}
        onAction={drive.runTreeAction}
        onOpenHome={() => void drive.openHome()}
        onOpenFavorites={() => void drive.openFavorites()}
        onOpenSharedFile={(node) => void drive.openNode(node)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <DriveHeader
          username={username}
          isAdmin={isAdmin}
          onLogout={onLogout}
          crumbs={drive.crumbs}
          query={drive.query}
          onQuery={drive.setQuery}
          onOpenNav={() => drive.setNavOpen(true)}
          onGoTo={(index) => void drive.goTo(index)}
        />
        <DriveToolbar
          busy={drive.busy}
          readOnly={drive.folder?.access === "read" || drive.folderId === "favorites"}
          onNewFolder={() => { drive.setField(""); drive.setDialog({ kind: "folder" }); }}
          onNewFile={() => { drive.setField(""); drive.setStatus(""); drive.setDialog({ kind: "file" }); }}
          onUpload={(files) => void drive.uploadFiles(files)}
        />
        {drive.status ? <p className="px-4 pb-2 text-sm text-destructive md:px-6">{drive.status}</p> : null}
        <DriveListing
          dragging={drive.dragging}
          searching={drive.searching}
          searchingAll={drive.searchingAll}
          favoritesView={drive.folderId === "favorites"}
          folder={drive.folder}
          visible={drive.visible}
          onOpen={(node) => void drive.openNode(node)}
          onEdit={(node) => void drive.startEdit(node)}
          onHistory={drive.setHistoryNode}
          onDialog={drive.setDialog}
          onField={drive.setField}
          favoriteIds={drive.favoriteIds}
          onFavorite={(node) => void drive.toggleFavorite(node)}
        />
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
