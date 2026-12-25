"use client";

import { Icon, IconButton, InputGroup, InputGroupAddon, TextBox } from "@tiag0ss/tsui";
import { FolderTree as FolderTreeIcon } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { UserMenu } from "@/components/UserMenu";
import type { NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function DriveHeader({
  username,
  isAdmin = false,
  onLogout,
  storageBytes = null,
  quotaBytes = null,
  onAdmin,
  onActivity,
  onDevelopers,
  onProfile,
  crumbs,
  query,
  onQuery,
  onOpenNav,
  onGoTo,
  hideSearch = false,
}: {
  username: string;
  isAdmin?: boolean;
  onLogout: () => void;
  storageBytes?: number | null;
  quotaBytes?: number | null;
  onAdmin?: () => void;
  onActivity?: () => void;
  onDevelopers?: () => void;
  onProfile?: () => void;
  crumbs: NodeItem[];
  query: string;
  onQuery: (value: string) => void;
  onOpenNav: () => void;
  onGoTo: (index: number) => void;
  hideSearch?: boolean;
}) {
  const { t } = useI18n();
  return (
    <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3 md:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <div className="flex items-center gap-2 md:hidden">
          <IconButton label={t("folders")} icon={<FolderTreeIcon className="size-4" />} onClick={onOpenNav} />
          <BrandLogo markOnly size={28} />
        </div>
        <nav className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          {crumbs.map((item, index) => (
            <span key={item.id} className="flex items-center gap-1">
              {index > 0 ? <span className="text-muted-foreground">/</span> : null}
              <button
                className={index === crumbs.length - 1 ? "font-medium" : "text-muted-foreground hover:text-foreground"}
                onClick={() => {
                  if (index === crumbs.length - 1) return;
                  onGoTo(index === 0 ? -1 : index);
                }}
              >
                {item.id === "favorites" ? t("favorites") : item.id === "shared" ? t("sharedWithMe") : item.id === "trash" ? t("trash") : item.id === "admin" ? t("admin") : item.id === "activity" ? t("activity") : item.id === "developers" ? t("developers") : item.id === "profile" ? t("profile") : item.home ? t("home") : item.shared ? item.name || item.ownerName || t("sharedWithMe") : item.root || (!item.parentId && !item.name) ? t("root") : item.name}
              </button>
            </span>
          ))}
        </nav>
      </div>
      {hideSearch ? <span className="ml-auto" /> : (
        <div className="ml-auto w-full sm:w-72">
          <InputGroup>
            <InputGroupAddon>
              <Icon name="search" size={14} />
            </InputGroupAddon>
            <TextBox
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
            />
          </InputGroup>
        </div>
      )}
      <div className="md:hidden">
        <UserMenu username={username} isAdmin={isAdmin} onLogout={onLogout} storageBytes={storageBytes} quotaBytes={quotaBytes} onAdmin={onAdmin} onActivity={onActivity} onDevelopers={onDevelopers} onProfile={onProfile} align="start" />
      </div>
    </header>
  );
}
