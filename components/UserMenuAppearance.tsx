"use client";

import {
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/provider";
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/i18n/config";
import {
  setThemeMode,
  setThemePalette,
  THEME_PALETTES,
  THEME_PALETTE_META,
  type ThemeMode,
  type ThemePalette,
} from "@/lib/theme";

export function UserMenuAppearance({
  mode,
  palette,
  onMode,
  onPalette,
}: {
  mode: ThemeMode;
  palette: ThemePalette;
  onMode: (mode: ThemeMode) => void;
  onPalette: (palette: ThemePalette) => void;
}) {
  const { t, locale, setLocale } = useI18n();
  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>{t("language")}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {LOCALES.map((code) => (
            <DropdownMenuItem key={code} onClick={() => setLocale(code as Locale)}>
              {LOCALE_LABELS[code]}
              {locale === code ? " ·" : ""}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>{t("theme")}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {(["system", "light", "dark"] as ThemeMode[]).map((value) => (
            <DropdownMenuItem
              key={value}
              onClick={() => {
                setThemeMode(value);
                onMode(value);
              }}
            >
              {value === "system" ? t("themeSystem") : value === "light" ? t("themeLight") : t("themeDark")}
              {mode === value ? " ·" : ""}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>{t("palette")}</DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          {THEME_PALETTES.map((value) => (
            <DropdownMenuItem
              key={value}
              onClick={() => {
                setThemePalette(value);
                onPalette(value);
              }}
            >
              <span className="size-2.5 rounded-full" style={{ background: THEME_PALETTE_META[value].swatchLight }} />
              {THEME_PALETTE_META[value].label}
              {palette === value ? " ·" : ""}
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  );
}
