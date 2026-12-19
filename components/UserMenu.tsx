"use client";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/provider";
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/i18n/config";
import {
  getStoredThemeMode,
  getStoredThemePalette,
  setThemeMode,
  setThemePalette,
  THEME_PALETTES,
  THEME_PALETTE_META,
  type ThemeMode,
} from "@/lib/theme";
import { useState } from "react";

export function UserMenu({ username, onLogout }: { username?: string; onLogout?: () => void }) {
  const { t, locale, setLocale } = useI18n();
  const [mode, setMode] = useState<ThemeMode>(() => (typeof window === "undefined" ? "system" : getStoredThemeMode()));
  const [palette, setPalette] = useState(() => (typeof window === "undefined" ? "synapse" : getStoredThemePalette()));

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        {username || LOCALE_LABELS[locale]}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <div className="px-2 py-1 text-xs text-muted-foreground">{t("language")}</div>
        {LOCALES.map((code) => (
          <DropdownMenuItem key={code} onClick={() => setLocale(code as Locale)}>
            {LOCALE_LABELS[code]}
            {locale === code ? " ·" : ""}
          </DropdownMenuItem>
        ))}
        <div className="px-2 py-1 text-xs text-muted-foreground">{t("theme")}</div>
        {(["system", "light", "dark"] as ThemeMode[]).map((value) => (
          <DropdownMenuItem
            key={value}
            onClick={() => {
              setThemeMode(value);
              setMode(value);
            }}
          >
            {value === "system" ? t("themeSystem") : value === "light" ? t("themeLight") : t("themeDark")}
            {mode === value ? " ·" : ""}
          </DropdownMenuItem>
        ))}
        <div className="px-2 py-1 text-xs text-muted-foreground">{t("palette")}</div>
        {THEME_PALETTES.map((value) => (
          <DropdownMenuItem
            key={value}
            onClick={() => {
              setThemePalette(value);
              setPalette(value);
            }}
          >
            {THEME_PALETTE_META[value].label}
            {palette === value ? " ·" : ""}
          </DropdownMenuItem>
        ))}
        {onLogout ? <DropdownMenuItem onClick={onLogout}>{t("logout")}</DropdownMenuItem> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
