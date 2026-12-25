import { Languages, Palette, SunMoon } from "lucide-react";
import { THEME_PALETTES, THEME_PALETTE_META, type DropdownItem, type ThemePalette } from "@tiag0ss/tsui";
import { menuItemLabel } from "@/components/menuItemLabel";
import { LOCALES, LOCALE_LABELS, type Locale } from "@/lib/i18n/config";
import type { MessageKey } from "@/lib/i18n/messages";

export function userMenuAppearanceItems({
  t,
  locale,
  setLocale,
  mode,
  palette,
  setMode,
  setPalette,
}: {
  t: (key: MessageKey) => string;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  mode: string;
  palette: string;
  setMode: (mode: "system" | "light" | "dark") => void;
  setPalette: (palette: ThemePalette) => void;
}): DropdownItem[] {
  return [
    {
      id: "language",
      label: menuItemLabel(<Languages className="size-4" />, t("language")),
      children: LOCALES.map((code) => ({
        id: `lang-${code}`,
        label: `${LOCALE_LABELS[code]}${locale === code ? " ·" : ""}`,
        onClick: () => setLocale(code),
      })),
    },
    {
      id: "theme",
      label: menuItemLabel(<SunMoon className="size-4" />, t("theme")),
      children: (["system", "light", "dark"] as const).map((value) => ({
        id: `theme-${value}`,
        label: `${value === "system" ? t("themeSystem") : value === "light" ? t("themeLight") : t("themeDark")}${mode === value ? " ·" : ""}`,
        onClick: () => setMode(value),
      })),
    },
    {
      id: "palette",
      label: menuItemLabel(<Palette className="size-4" />, t("palette")),
      children: THEME_PALETTES.map((value) => ({
        id: `palette-${value}`,
        label: menuItemLabel(
          <span className="size-2.5 rounded-full" style={{ background: THEME_PALETTE_META[value].swatchLight }} />,
          `${THEME_PALETTE_META[value].label}${palette === value ? " ·" : ""}`,
        ),
        onClick: () => setPalette(value),
      })),
    },
  ];
}
