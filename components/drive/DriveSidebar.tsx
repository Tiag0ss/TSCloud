"use client";

import { Home, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/BrandLogo";
import { FolderTree, type FolderTreeAction, type FolderTreeNode } from "@/components/FolderTree";
import { SharedFileList } from "@/components/drive/SharedFileList";
import type { NodeItem } from "@/components/drive/types";
import { UserMenu } from "@/components/UserMenu";
import { useI18n } from "@/lib/i18n/provider";

export function DriveSidebar({
  username,
  isAdmin = false,
  onLogout,
  navOpen,
  tree,
  extraRoots,
  sharedTrees,
  sharedFiles,
  favoriteIds,
  folderId,
  expanded,
  onClose,
  onToggle,
  onOpen,
  onAction,
  onOpenHome,
  onOpenFavorites,
  onOpenSharedFile,
}: {
  username: string;
  isAdmin?: boolean;
  onLogout: () => void;
  navOpen: boolean;
  tree: FolderTreeNode | null;
  extraRoots: FolderTreeNode[];
  sharedTrees: FolderTreeNode[];
  sharedFiles: NodeItem[];
  favoriteIds: Set<string>;
  folderId: string | null;
  expanded: Set<string>;
  onClose: () => void;
  onToggle: (id: string) => void;
  onOpen: (node: FolderTreeNode) => void;
  onAction: (action: FolderTreeAction, node: FolderTreeNode) => void;
  onOpenHome: () => void;
  onOpenFavorites: () => void;
  onOpenSharedFile: (node: NodeItem) => void;
}) {
  const { t } = useI18n();
  const hasShared = sharedTrees.length > 0 || sharedFiles.length > 0;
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
          <p className="mt-4 px-3 pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("folders")}</p>
          <button
            type="button"
            className={`mb-1 flex items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm ${
              folderId === "home" ? "bg-accent font-medium" : "hover:bg-muted"
            }`}
            onClick={onOpenHome}
          >
            <Home className="size-4 shrink-0 text-primary" />
            <span>{t("home")}</span>
          </button>
          <FolderTree
            tree={tree}
            currentId={folderId}
            expanded={expanded}
            onToggle={onToggle}
            onOpen={onOpen}
            onAction={onAction}
            favoriteIds={favoriteIds}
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
            />
          ))}
          {hasShared ? (
            <>
              <p className="mt-4 px-3 pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("sharedWithMe")}</p>
              {sharedTrees.map((item) => (
                <FolderTree
                  key={item.id}
                  tree={item}
                  currentId={folderId}
                  expanded={expanded}
                  onToggle={onToggle}
                  onOpen={onOpen}
                  onAction={onAction}
                  favoriteIds={favoriteIds}
                />
              ))}
              <SharedFileList items={sharedFiles} onOpen={onOpenSharedFile} />
            </>
          ) : null}
        </nav>
        <div className="border-t px-3 py-3">
          <UserMenu username={username} isAdmin={isAdmin} onLogout={onLogout} variant="sidebar" />
        </div>
      </aside>
    </>
  );
}
