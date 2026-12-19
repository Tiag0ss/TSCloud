export type Locale = "pt" | "en" | "es" | "fr";

export const LOCALES: readonly Locale[] = ["pt", "en", "es", "fr"] as const;

export const LOCALE_LABELS: Record<Locale, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
  fr: "Français",
};

export const LOCALE_COOKIE = "tscloud_locale";
export const LOCALE_MAX_AGE_SEC = 365 * 24 * 60 * 60;

export function isLocale(value: string | undefined | null): value is Locale {
  return value === "pt" || value === "en" || value === "es" || value === "fr";
}

export function htmlLang(locale: Locale) {
  if (locale === "pt") return "pt-PT";
  return locale;
}

export function detectLocale(cookieVal: string | undefined, acceptLang: string): Locale {
  if (isLocale(cookieVal)) return cookieVal;
  const al = acceptLang.toLowerCase();
  if (al.startsWith("pt") || al.includes(",pt") || al.includes(" pt")) return "pt";
  if (al.startsWith("es") || al.includes(",es") || al.includes(" es")) return "es";
  if (al.startsWith("fr") || al.includes(",fr") || al.includes(" fr")) return "fr";
  return "en";
}

export function persistLocaleClient(locale: Locale) {
  if (typeof document === "undefined") return;
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=${LOCALE_MAX_AGE_SEC}; SameSite=Lax`;
  try {
    localStorage.setItem(LOCALE_COOKIE, locale);
  } catch {
    /* ignore */
  }
}

export function readLocaleStorage(): Locale | null {
  if (typeof localStorage === "undefined") return null;
  try {
    const value = localStorage.getItem(LOCALE_COOKIE);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
}
