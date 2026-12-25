"use client";

import { BookOpen, ChevronsUpDown, KeyRound, LogOut, MonitorSmartphone, ScrollText, Shield, Sparkles, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DropdownMenu, Modal, useTheme, type DropdownItem } from "@tiag0ss/tsui";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { formatSize } from "@/components/drive/format";
import { menuItemLabel } from "@/components/menuItemLabel";
import { SyncAppsPanel } from "@/components/SyncAppsPanel";
import { UserAvatar } from "@/components/UserAvatar";
import { userMenuAppearanceItems } from "@/components/UserMenuAppearance";
import { WhatsNewDialog } from "@/components/WhatsNewDialog";
import { useI18n } from "@/lib/i18n/provider";
import { LOCALE_LABELS } from "@/lib/i18n/config";

export function UserMenu({
  username,
  isAdmin = false,
  onLogout,
  storageBytes = null,
  quotaBytes = null,
  onAdmin,
  onActivity,
  onDevelopers,
  onProfile,
  variant = "compact",
  align = "end",
}: {
  username?: string;
  isAdmin?: boolean;
  onLogout?: () => void;
  storageBytes?: number | null;
  quotaBytes?: number | null;
  onAdmin?: () => void;
  onActivity?: () => void;
  onDevelopers?: () => void;
  onProfile?: () => void;
  variant?: "compact" | "sidebar";
  align?: "start" | "end";
}) {
  const { t, locale, setLocale } = useI18n();
  const { mode, palette, setMode, setPalette } = useTheme();
  const router = useRouter();
  const [syncOpen, setSyncOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordDone, setPasswordDone] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const label = username || t("account");
  const storageLabel = typeof storageBytes === "number"
    ? `${t("storageUsed")}: ${formatSize(storageBytes)}${typeof quotaBytes === "number" ? ` / ${formatSize(quotaBytes)}` : ""}`
    : t("account");

  const items: DropdownItem[] = [];
  if (username) {
    items.push(
      { id: "profile", label: menuItemLabel(<UserRound className="size-4" />, t("profile")), onClick: () => (onProfile ? onProfile() : router.push("/?folder=profile")) },
      { id: "activity", label: menuItemLabel(<ScrollText className="size-4" />, t("activity")), onClick: () => (onActivity ? onActivity() : router.push("/?folder=activity")) },
      { id: "downloads", label: menuItemLabel(<MonitorSmartphone className="size-4" />, t("downloads")), onClick: () => setSyncOpen(true) },
      { id: "password", label: menuItemLabel(<KeyRound className="size-4" />, t("changePassword")), onClick: () => { setPasswordDone(false); setPasswordOpen(true); } },
      { id: "developers", label: menuItemLabel(<BookOpen className="size-4" />, t("developers")), onClick: () => (onDevelopers ? onDevelopers() : router.push("/?folder=developers")) },
      { id: "whats-new", label: menuItemLabel(<Sparkles className="size-4" />, t("whatsNew")), onClick: () => setWhatsNewOpen(true) },
    );
    if (isAdmin) items.push({ id: "admin", label: menuItemLabel(<Shield className="size-4" />, t("admin")), onClick: () => (onAdmin ? onAdmin() : router.push("/?folder=admin")) });
  }
  items.push(...userMenuAppearanceItems({ t, locale, setLocale, mode, palette, setMode, setPalette }));
  if (onLogout) {
    items.push({ id: "logout-sep", label: "", separator: true });
    items.push({ id: "logout", label: menuItemLabel(<LogOut className="size-4" />, t("logout")), onClick: onLogout });
  }

  const trigger = variant === "sidebar" ? (
    <span className="flex w-full items-center gap-3 text-left">
      <UserAvatar name={username || locale} size={36} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{label}</span>
        <span className="block truncate text-xs text-muted-foreground">{storageLabel}</span>
      </span>
      <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
    </span>
  ) : (
    <span className="inline-flex items-center gap-2">
      <UserAvatar name={username || locale} size={32} />
      <span className="hidden max-w-28 truncate text-sm font-medium sm:inline">{username || LOCALE_LABELS[locale]}</span>
      <span className="sr-only">{label}</span>
    </span>
  );

  return (
    <>
      <div className={variant === "sidebar" ? "tscloud-user-menu tscloud-user-menu-sidebar" : `tscloud-user-menu tscloud-user-menu-compact ${align === "start" ? "tscloud-user-menu-start" : "tscloud-user-menu-end"}`}>
        <DropdownMenu label={trigger} items={items} />
      </div>
      <Modal
        open={syncOpen}
        title={t("clientsTitle")}
        size="lg"
        closeLabel={t("close")}
        onClose={() => setSyncOpen(false)}
      >
        <SyncAppsPanel />
      </Modal>
      <Modal
        open={passwordOpen}
        title={t("changePassword")}
        closeLabel={t("close")}
        onClose={() => setPasswordOpen(false)}
      >
        {passwordDone ? <p className="text-sm text-muted-foreground">{t("passwordChanged")}</p> : (
          <ChangePasswordForm onDone={() => setPasswordDone(true)} />
        )}
      </Modal>
      <WhatsNewDialog open={whatsNewOpen} onOpenChange={setWhatsNewOpen} />
    </>
  );
}
