"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FileHistoryPanel } from "@/components/FileHistoryPanel";
import { findAnyFolderPath, isFolderTreeNode, type FolderTreeNode } from "@/components/FolderTree";
import { treeNodeToItem } from "@/components/drive/format";
import { FILE_TYPES } from "@/components/drive/fileTypes";
import { DeleteConfirm } from "@/components/drive/DeleteConfirm";
import { FolderStyleForm } from "@/components/drive/FolderStyleForm";
import { MoveForm } from "@/components/drive/MoveForm";
import { ShareForm } from "@/components/drive/ShareForm";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import type { MessageKey } from "@/lib/i18n/messages";
import { useI18n } from "@/lib/i18n/provider";

function dialogTitle(dialog: DriveDialog | null, t: (key: MessageKey) => string) {
  const kind = dialog?.kind;
  if (kind === "folder") return t("newFolder");
  if (kind === "file") {
    const type = FILE_TYPES.find((item) => item.ext === dialog?.ext);
    return type ? t(type.label) : t("newFile");
  }
  if (kind === "rename") return t("rename");
  if (kind === "share") return t("share");
  if (kind === "protect") return t("protect");
  if (kind === "delete") return t("delete");
  if (kind === "move") return t("move");
  if (kind === "purge") return t("deleteForever");
  if (kind === "emptyTrash") return t("emptyTrash");
  if (kind === "unlock") return t("unlock");
  if (kind === "style") return t("customizeFolder");
  return "";
}

export function DriveDialogs({
  dialog,
  field,
  status,
  folder,
  folderId,
  tree,
  extraRoots,
  sharedTrees,
  historyNode,
  onField,
  onStatus,
  onDialog,
  onHistory,
  onCreateFolder,
  onCreateFile,
  onLoad,
  onAfterMutation,
  onTree,
  onStack,
  onNav,
}: {
  dialog: DriveDialog | null;
  field: string;
  status: string;
  folder: NodeItem | null;
  folderId: string | null;
  tree: FolderTreeNode | null;
  extraRoots: FolderTreeNode[];
  sharedTrees: FolderTreeNode[];
  historyNode: NodeItem | null;
  onField: (value: string) => void;
  onStatus: (value: string) => void;
  onDialog: (dialog: DriveDialog | null) => void;
  onHistory: (node: NodeItem | null) => void;
  onCreateFolder: () => Promise<void>;
  onCreateFile: () => Promise<void>;
  onLoad: (id?: string | null) => Promise<void>;
  onAfterMutation: (deleted?: NodeItem) => Promise<void>;
  onTree: (tree: FolderTreeNode) => void;
  onStack: (update: NodeItem[] | ((prev: NodeItem[]) => NodeItem[])) => void;
  onNav: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const [historyPreview, setHistoryPreview] = useState(false);
  return (
    <>
      <Dialog open={historyNode !== null} onOpenChange={(open) => {
        if (!open && !historyPreview) {
          onHistory(null);
          setHistoryPreview(false);
        }
      }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("history")}</DialogTitle>
          </DialogHeader>
          {historyNode ? (
            <FileHistoryPanel
              fileId={historyNode.id}
              fileName={historyNode.name}
              onRestored={() => void onLoad(folderId)}
              onPreviewOpen={setHistoryPreview}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={dialog !== null} onOpenChange={(open) => { if (!open) { onDialog(null); onStatus(""); } }}>
        <DialogContent className={dialog?.kind === "style" ? "sm:max-w-md" : undefined}>
          <DialogHeader>
            <DialogTitle>{dialogTitle(dialog, t)}</DialogTitle>
          </DialogHeader>
          {!dialog ? null : dialog.kind === "share" ? (
            <ShareForm node={dialog.node!} onDone={() => onDialog(null)} />
          ) : dialog.kind === "style" && dialog.node ? (
            <FolderStyleForm
              node={dialog.node}
              onError={() => onStatus(t("error"))}
              onDone={async () => {
                onDialog(null);
                await onLoad(folderId);
              }}
            />
          ) : dialog.kind === "delete" ? (
            <DeleteConfirm
              nodes={dialog.nodes?.length ? dialog.nodes : dialog.node ? [dialog.node] : []}
              status={status}
              onError={() => onStatus(t("error"))}
              onCancel={() => onDialog(null)}
              onDone={async (deleted) => {
                onDialog(null);
                const current = deleted.find((node) => node.id === folderId) ?? deleted[0];
                await onAfterMutation(current);
              }}
            />
          ) : dialog.kind === "purge" ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">{t("confirmDeleteForever")}</p>
              <p className="font-medium">{dialog.node?.name}</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => onDialog(null)}>{t("cancel")}</Button>
                <Button variant="destructive" onClick={async () => {
                  if (!dialog.node) return;
                  const res = await fetch(`/api/trash/${dialog.node.id}`, { method: "DELETE" });
                  if (!res.ok) { onStatus(t("error")); return; }
                  onDialog(null);
                  await onLoad(folderId);
                }}>{t("deleteForever")}</Button>
              </div>
            </div>
          ) : dialog.kind === "emptyTrash" ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">{t("confirmEmptyTrash")}</p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => onDialog(null)}>{t("cancel")}</Button>
                <Button variant="destructive" onClick={async () => {
                  const res = await fetch("/api/trash", { method: "DELETE" });
                  if (!res.ok) { onStatus(t("error")); return; }
                  onDialog(null);
                  await onLoad(folderId);
                }}>{t("emptyTrash")}</Button>
              </div>
            </div>
          ) : dialog.kind === "move" ? (
            <MoveForm
              nodes={dialog.nodes?.length ? dialog.nodes : dialog.node ? [dialog.node] : []}
              tree={tree}
              extraRoots={extraRoots}
              sharedTrees={sharedTrees}
              status={status}
              onError={onStatus}
              onCancel={() => onDialog(null)}
              onDone={async () => {
                onDialog(null);
                await onLoad(folderId);
              }}
            />
          ) : (
            <form className="flex flex-col gap-3" onSubmit={async (event) => {
              event.preventDefault();
              if (!dialog) return;
              if (dialog.kind === "folder") await onCreateFolder();
              if (dialog.kind === "file") await onCreateFile();
              if (dialog.kind === "rename" && dialog.node) {
                await fetch(`/api/nodes/${dialog.node.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: field }) });
                onDialog(null);
                await onLoad(folderId);
              }
              if (dialog.kind === "unlock" && dialog.node) {
                const res = await fetch(`/api/nodes/${dialog.node.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ unlock: field }) });
                if (!res.ok) { onStatus(res.status === 429 ? t("tooMany") : t("badLogin")); return; }
                onDialog(null);
                const unlockedTree = await fetch("/api/nodes/tree").then((item) => item.json());
                const nextTree = unlockedTree && typeof unlockedTree === "object" && "tree" in unlockedTree && isFolderTreeNode(unlockedTree.tree)
                  ? unlockedTree.tree
                  : undefined;
                if (nextTree) onTree(nextTree);
                const nextShared = Array.isArray(unlockedTree?.shared) ? unlockedTree.shared.filter(isFolderTreeNode) : sharedTrees;
                const nextRoots = Array.isArray(unlockedTree?.extraRoots) ? unlockedTree.extraRoots.filter(isFolderTreeNode) : extraRoots;
                const path = findAnyFolderPath(nextTree ?? tree, nextShared, dialog.node.id, nextRoots);
                if (path) onStack(path.slice(0, -1).map(treeNodeToItem));
                else if (dialog.node.id !== folderId) onStack((prev) => (folder ? [...prev, folder] : prev));
                onNav(false);
                await onLoad(dialog.node.id);
              }
              if (dialog.kind === "protect" && dialog.node) {
                await fetch(`/api/nodes/${dialog.node.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: field || null }) });
                onDialog(null);
                await onLoad(folderId);
              }
            }}>
              <Input
                type={dialog?.kind === "folder" || dialog?.kind === "file" || dialog?.kind === "rename" ? "text" : "password"}
                value={field}
                onChange={(e) => onField(e.target.value)}
                placeholder={dialog?.kind === "protect" || dialog?.kind === "unlock" ? t("folderPassword") : t("name")}
                autoComplete={dialog?.kind === "protect" || dialog?.kind === "unlock" ? "off" : undefined}
              />
              {dialog?.kind === "protect" && dialog.node?.protected ? (
                <Button type="button" variant="outline" onClick={async () => {
                  await fetch(`/api/nodes/${dialog.node!.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: null }) });
                  onDialog(null);
                  await onLoad(folderId);
                }}>{t("removePassword")}</Button>
              ) : null}
              {status ? <p className="text-sm text-destructive">{status}</p> : null}
              <Button type="submit">{dialog?.kind === "folder" || dialog?.kind === "file" ? t("create") : t("save")}</Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
