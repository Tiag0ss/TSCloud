"use client";

import { BookOpen, ChevronsUpDown, KeyRound, LogOut, MonitorSmartphone, ScrollText, Shield, Sparkles, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChangePasswordForm } from "@/components/ChangePasswordForm";
import { formatSize } from "@/components/drive/format";
import { SyncAppsPanel } from "@/components/SyncAppsPanel";
import { UserAvatar } from "@/components/UserAvatar";
import { UserMenuAppearance } from "@/components/UserMenuAppearance";
import { WhatsNewDialog } from "@/components/WhatsNewDialog";
import { useI18n } from "@/lib/i18n/provider";
import { LOCALE_LABELS } from "@/lib/i18n/config";
import { getStoredThemeMode, getStoredThemePalette, type ThemeMode, type ThemePalette } from "@/lib/theme";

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
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [mode, setMode] = useState<ThemeMode>(() => (typeof window === "undefined" ? "system" : getStoredThemeMode()));
  const [palette, setPalette] = useState<ThemePalette>(() => (typeof window === "undefined" ? "synapse" : getStoredThemePalette()));
  const [syncOpen, setSyncOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordDone, setPasswordDone] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const label = username || t("account");
  const storageLabel = typeof storageBytes === "number"
    ? `${t("storageUsed")}: ${formatSize(storageBytes)}${typeof quotaBytes === "number" ? ` / ${formatSize(quotaBytes)}` : ""}`
    : t("account");

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            variant === "sidebar" ? (
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-muted aria-expanded:bg-muted"
              />
            ) : (
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full p-0.5 pr-2 transition-colors hover:bg-muted aria-expanded:bg-muted"
                aria-label={label}
              />
            )
          }
        >
          <UserAvatar name={username || locale} size={variant === "sidebar" ? 36 : 32} />
          {variant === "sidebar" ? (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{label}</span>
                <span className="block truncate text-xs text-muted-foreground">{storageLabel}</span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
            </>
          ) : (
            <span className="hidden max-w-28 truncate text-sm font-medium sm:inline">{username || LOCALE_LABELS[locale]}</span>
          )}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={variant === "sidebar" ? "start" : "end"}
          side={variant === "sidebar" ? "top" : "bottom"}
          className="min-w-56"
        >
          <div className="flex items-center gap-2 px-2 py-2">
            <UserAvatar name={username || locale} size={32} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{label}</p>
              <p className="truncate text-xs text-muted-foreground">{username ? storageLabel : t("language")}</p>
            </div>
          </div>
          <DropdownMenuSeparator />
          {username ? (
            <>
              <DropdownMenuItem onClick={() => (onProfile ? onProfile() : router.push("/?folder=profile"))}>
                <UserRound />
                {t("profile")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => (onActivity ? onActivity() : router.push("/?folder=activity"))}>
                <ScrollText />
                {t("activity")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSyncOpen(true)}>
                <MonitorSmartphone />
                {t("downloads")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { setPasswordDone(false); setPasswordOpen(true); }}>
                <KeyRound />
                {t("changePassword")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => (onDevelopers ? onDevelopers() : router.push("/?folder=developers"))}>
                <BookOpen />
                {t("developers")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setWhatsNewOpen(true)}>
                <Sparkles />
                {t("whatsNew")}
              </DropdownMenuItem>
              {isAdmin ? (
                <DropdownMenuItem onClick={() => (onAdmin ? onAdmin() : router.push("/?folder=admin"))}>
                  <Shield />
                  {t("admin")}
                </DropdownMenuItem>
              ) : null}
            </>
          ) : null}
          <UserMenuAppearance mode={mode} palette={palette} onMode={setMode} onPalette={setPalette} />
          {onLogout ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onLogout}>
                <LogOut />
                {t("logout")}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={syncOpen} onOpenChange={setSyncOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("clientsTitle")}</DialogTitle>
          </DialogHeader>
          <SyncAppsPanel />
        </DialogContent>
      </Dialog>
      <Dialog open={passwordOpen} onOpenChange={setPasswordOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("changePassword")}</DialogTitle>
          </DialogHeader>
          {passwordDone ? <p className="text-sm text-muted-foreground">{t("passwordChanged")}</p> : (
            <ChangePasswordForm onDone={() => setPasswordDone(true)} />
          )}
        </DialogContent>
      </Dialog>
      <WhatsNewDialog open={whatsNewOpen} onOpenChange={setWhatsNewOpen} />
    </>
  );
}
