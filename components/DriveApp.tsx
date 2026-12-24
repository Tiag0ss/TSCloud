"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { AdminPanel } from "@/app/admin/_components/AdminPanel";
import { DeveloperApps } from "@/app/developers/_components/DeveloperApps";
import { ActivityPanel } from "@/components/ActivityPanel";
import { FilePreview } from "@/components/FilePreview";
import { ProfilePanel } from "@/components/ProfilePanel";
import { DriveDialogs } from "@/components/drive/DriveDialogs";
import { DriveHeader } from "@/components/drive/DriveHeader";
import { DriveListing } from "@/components/drive/DriveListing";
import { DriveSidebar } from "@/components/drive/DriveSidebar";
import { downloadNodes, downloadVaultFile } from "@/components/drive/download";
import { restoreVaultNode } from "@/lib/vaultActions";
import { hasNodeDrag, readNodeDrag } from "@/components/drive/nodeDrag";
import { DriveToolbar } from "@/components/drive/DriveToolbar";
import { TextEditorOverlay } from "@/components/drive/TextEditorOverlay";
import { WhatsNewHost } from "@/components/WhatsNewHost";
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
  const profileView = drive.folderId === "profile";
  const panelView = adminView || activityView || developersView || profileView;
  const openHome = drive.openHome;
  const selectionKey = `${drive.folderId ?? ""}:${drive.query}`;
  const [selection, setSelection] = useState<{ key: string; ids: Set<string> }>({ key: selectionKey, ids: new Set() });
  const selectedIds = selection.key === selectionKey ? selection.ids : new Set<string>();
  const trashView = drive.folderId === "trash";
  const readOnly = drive.folder?.access === "read" || drive.folderId === "favorites" || drive.folderId === "shared" || trashView;
  const [storageBytes, setStorageBytes] = useState<number | null>(null);
  const [quotaBytes, setQuotaBytes] = useState<number | null>(null);
  const [fileDrag, setFileDrag] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const selectedNodes = drive.visible.filter((node) => selectedIds.has(node.id));
  const writableSelected = selectedNodes.filter((node) => !node.root && node.id !== drive.tree?.id && node.access !== "read");
  const canDownloadFolder = Boolean(
    drive.folder &&
    !drive.folder.home &&
    drive.folderId !== "home" &&
    drive.folderId !== "favorites" &&
    drive.folderId !== "shared" &&
    drive.folderId !== "trash" &&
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

  async function downloadCurrent(nodes: { id: string; kind: "folder" | "file"; name?: string; sealed?: boolean }[]) {
    const vaultId = drive.crumbs.some((item) => item.protected) ? drive.crumbs.filter((item) => item.protected).at(-1)?.id ?? null : null;
    if (vaultId) {
      try {
        for (const node of nodes) {
          if (node.kind === "file") await downloadVaultFile(node.id, node.name || "download", vaultId);
        }
        if (nodes.some((node) => node.kind === "folder")) drive.setStatus(t("vaultFolderDownload"));
      } catch {
        drive.setStatus(t("error"));
      }
      return;
    }
    const ok = await downloadNodes(nodes);
    if (!ok) drive.setStatus(t("error"));
  }

  function clearDrag() {
    dragDepth.current = 0;
    setDragging(false);
    setFileDrag(false);
  }

  function markDrag(event: DragEvent) {
    if (panelView || trashView) return;
    if (hasNodeDrag(event)) {
      setDragging(true);
      setFileDrag(false);
      return;
    }
    if (drive.folder?.home || drive.folderId === "home" || drive.folder?.access === "read") return;
    if (![...event.dataTransfer.types].includes("Files")) return;
    setDragging(true);
    setFileDrag(true);
  }

  useEffect(() => {
    if (drive.folderId === "admin" && !isAdmin) void openHome();
  }, [drive.folderId, isAdmin, openHome]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/auth")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && typeof data.user?.storageBytes === "number") setStorageBytes(data.user.storageBytes);
        if (!cancelled) setQuotaBytes(typeof data.user?.quotaBytes === "number" ? data.user.quotaBytes : null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [drive.tree, drive.extraRoots, drive.folderId]);

  useEffect(() => {
    window.addEventListener("dragend", clearDrag);
    return () => window.removeEventListener("dragend", clearDrag);
  }, []);

  return (
    <div
      className={`flex bg-background ${panelView ? "h-dvh overflow-hidden" : "min-h-screen"}`}
      onDragEnter={(event) => {
        event.preventDefault();
        dragDepth.current += 1;
        markDrag(event);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        markDrag(event);
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) clearDrag();
      }}
      onDrop={(event) => {
        event.preventDefault();
        clearDrag();
        if (panelView || trashView || drive.folder?.access === "read" || drive.folder?.home || drive.folderId === "home") return;
        if (hasNodeDrag(event)) {
          if (drive.folderId) void drive.moveNodes(readNodeDrag(event), drive.folderId);
          return;
        }
        void drive.uploadFiles(event.dataTransfer.files);
      }}
    >
      <DriveSidebar
        username={username}
        isAdmin={isAdmin}
        onLogout={onLogout}
        storageBytes={storageBytes}
        quotaBytes={quotaBytes}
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
        onOpenTrash={() => void drive.openTrash()}
        onMoveInto={(ids, folderId) => void drive.moveNodes(ids, folderId)}
        onDropFiles={(files, folderId) => void drive.uploadFiles(files, folderId)}
        onOpenAdmin={isAdmin ? () => void drive.openAdmin() : undefined}
        onOpenActivity={() => void drive.openActivity()}
        onOpenDevelopers={() => void drive.openDevelopers()}
        onOpenProfile={() => void drive.openProfile()}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <DriveHeader
          username={username}
          isAdmin={isAdmin}
          onLogout={onLogout}
          storageBytes={storageBytes}
          quotaBytes={quotaBytes}
          onAdmin={isAdmin ? () => void drive.openAdmin() : undefined}
          onActivity={() => void drive.openActivity()}
          onDevelopers={() => void drive.openDevelopers()}
          onProfile={() => void drive.openProfile()}
          crumbs={drive.crumbs}
          query={drive.query}
          onQuery={drive.setQuery}
          onOpenNav={() => drive.setNavOpen(true)}
          onGoTo={(index) => void drive.goTo(index)}
          hideSearch={panelView || trashView}
        />
        {adminView ? (
          <AdminPanel username={username} />
        ) : activityView ? (
          <ActivityPanel />
        ) : developersView ? (
          <DeveloperApps />
        ) : profileView ? (
          <ProfilePanel />
        ) : (
          <>
            <DriveToolbar
              busy={drive.busy}
              readOnly={readOnly}
              trashView={trashView}
              foldersOnly={Boolean(drive.folder?.home || drive.folderId === "home")}
              selectedCount={selectedNodes.length}
              canDownloadFolder={canDownloadFolder}
              onNewFolder={() => { drive.setField(""); drive.setDialog({ kind: "folder" }); }}
              onNewFile={(ext) => { drive.setField(""); drive.setStatus(""); drive.setDialog({ kind: "file", ext }); }}
              onUpload={(files) => void drive.uploadFiles(files)}
              onDownloadFolder={() => drive.folder && void downloadCurrent([drive.folder])}
              onDownloadSelected={trashView ? undefined : () => void downloadCurrent(drive.visible.filter((node) => selectedIds.has(node.id)))}
              onMoveSelected={readOnly || writableSelected.length === 0 ? undefined : () => drive.setDialog({ kind: "move", nodes: writableSelected })}
              onDeleteSelected={readOnly || writableSelected.length === 0 ? undefined : () => drive.setDialog({ kind: "delete", nodes: writableSelected })}
              onEmptyTrash={trashView ? () => drive.setDialog({ kind: "emptyTrash" }) : undefined}
            />
            {drive.status ? <p className="px-4 pb-2 text-sm text-destructive md:px-6">{drive.status}</p> : null}
            <DriveListing
              username={username}
              dragging={dragging}
              fileDrag={fileDrag}
              searching={drive.searching}
              searchingAll={drive.searchingAll}
              favoritesView={drive.folderId === "favorites"}
              sharedView={drive.folderId === "shared"}
              trashView={trashView}
              canDrag={!readOnly && !drive.searchingAll}
              folder={drive.folder}
              visible={drive.visible}
              onOpen={(node) => { if (!trashView) void drive.openNode(node); }}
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
              onMoveInto={(ids, folder) => void drive.moveNodes(ids, folder.id)}
              onDropFiles={(files, folder) => void drive.uploadFiles(files, folder.id)}
              onRestore={(node) => {
                void restoreVaultNode(node).then(async (res) => {
                  if (!res.ok) drive.setStatus(t("error"));
                  await drive.load(drive.folderId);
                }).catch(() => drive.setStatus(t("error")));
              }}
              onPurge={(node) => drive.setDialog({ kind: "purge", node })}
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
        crumbs={drive.crumbs}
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
      <WhatsNewHost />
    </div>
  );
}
