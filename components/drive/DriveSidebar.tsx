"use client";

import { Plus, Star, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/BrandLogo";
import { FolderTree, type FolderTreeAction, type FolderTreeNode } from "@/components/FolderTree";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

export function DriveSidebar({
  username,
  isAdmin = false,
  onLogout,
  storageBytes = null,
  quotaBytes = null,
  navOpen,
  tree,
  extraRoots,
  favoriteIds,
  folderId,
  expanded,
  onClose,
  onToggle,
  onOpen,
  onAction,
  onNewRootFolder,
  onOpenFavorites,
  onOpenShared,
  onOpenTrash,
  onMoveInto,
  onDropFiles,
  onOpenAdmin,
  onOpenActivity,
  onOpenDevelopers,
  onOpenProfile,
}: {
  username: string;
  isAdmin?: boolean;
  onLogout: () => void;
  storageBytes?: number | null;
  quotaBytes?: number | null;
  navOpen: boolean;
  tree: FolderTreeNode | null;
  extraRoots: FolderTreeNode[];
  favoriteIds: Set<string>;
  folderId: string | null;
  expanded: Set<string>;
  onClose: () => void;
  onToggle: (id: string) => void;
  onOpen: (node: FolderTreeNode) => void;
  onAction: (action: FolderTreeAction, node: FolderTreeNode) => void;
  onNewRootFolder: () => void;
  onOpenFavorites: () => void;
  onOpenShared: () => void;
  onOpenTrash: () => void;
  onMoveInto?: (ids: string[], folderId: string) => void;
  onDropFiles?: (files: FileList, folderId: string) => void;
  onOpenAdmin?: () => void;
  onOpenActivity?: () => void;
  onOpenDevelopers?: () => void;
  onOpenProfile?: () => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {navOpen ? (
        <button type="button" className="fixed inset-0 z-30 bg-black/20 md:hidden" aria-label={t("cancel")} onClick={onClose} />
      ) : null}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 shrink-0 flex-col border-r bg-card md:static md:z-0 md:flex ${
          navOpen ? "flex" : "hidden md:flex"
        }`}
      >
        <div className="flex items-start justify-between gap-2 px-5 py-5">
          <BrandLogo showTagline />
          <Button className="md:hidden" size="icon-sm" variant="ghost" onClick={onClose} aria-label={t("cancel")}>
            <X className="size-4" />
          </Button>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-3">
          <button
            type="button"
            className={`mb-1 flex items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${
              folderId === "favorites" ? "bg-accent font-medium" : "hover:bg-muted"
            }`}
            onClick={onOpenFavorites}
          >
            <Star className={`size-4 shrink-0 ${folderId === "favorites" ? "fill-current text-primary" : "text-primary"}`} />
            <span>{t("favorites")}</span>
          </button>
          <button
            type="button"
            className={`mb-1 flex items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${
              folderId === "shared" ? "bg-accent font-medium" : "hover:bg-muted"
            }`}
            onClick={onOpenShared}
          >
            <Users className="size-4 shrink-0 text-primary" />
            <span>{t("sharedWithMe")}</span>
          </button>
          <button
            type="button"
            className={`mb-1 flex items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${
              folderId === "trash" ? "bg-accent font-medium" : "hover:bg-muted"
            }`}
            onClick={onOpenTrash}
          >
            <Trash2 className="size-4 shrink-0 text-primary" />
            <span>{t("trash")}</span>
          </button>
          <div className="mt-4 flex items-center justify-between px-3 pb-2">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("folders")}</p>
            <Button size="icon-xs" variant="ghost" aria-label={t("newFolder")} onClick={onNewRootFolder}>
              <Plus className="size-3.5" />
            </Button>
          </div>
          <FolderTree
            tree={tree}
            currentId={folderId}
            expanded={expanded}
            onToggle={onToggle}
            onOpen={onOpen}
            onAction={onAction}
            favoriteIds={favoriteIds}
            onMoveInto={onMoveInto}
            onDropFiles={onDropFiles}
          />
          {extraRoots.map((item) => (
            <FolderTree
              key={item.id}
              tree={item}
              currentId={folderId}
              expanded={expanded}
              onToggle={onToggle}
              onOpen={onOpen}
              onAction={onAction}
              favoriteIds={favoriteIds}
              onMoveInto={onMoveInto}
              onDropFiles={onDropFiles}
            />
          ))}
        </nav>
        <div className="border-t px-3 py-3">
          <UserMenu username={username} isAdmin={isAdmin} onLogout={onLogout} storageBytes={storageBytes} quotaBytes={quotaBytes} onAdmin={onOpenAdmin} onActivity={onOpenActivity} onDevelopers={onOpenDevelopers} onProfile={onOpenProfile} variant="sidebar" />
        </div>
      </aside>
    </>
  );
}
