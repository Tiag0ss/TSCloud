"use client";

import React, { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import { htmlLang, isLocale, persistLocaleClient, readLocaleStorage, type Locale } from "./config";
import { catalogs, translate, type MessageKey } from "./messages";

type Ctx = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey) => string;
};

const I18nContext = createContext<Ctx | null>(null);
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function browserLocale(fallback: Locale): Locale {
  const stored = readLocaleStorage();
  if (stored) return stored;
  const fromBrowser = navigator.language.toLowerCase();
  if (fromBrowser.startsWith("pt")) return "pt";
  if (fromBrowser.startsWith("es")) return "es";
  if (fromBrowser.startsWith("fr")) return "fr";
  return fallback;
}

export function I18nProvider({ children, initialLocale }: { children: React.ReactNode; initialLocale: Locale }) {
  const locale = useSyncExternalStore(
    subscribe,
    () => browserLocale(initialLocale),
    () => initialLocale,
  );

  const setLocale = (next: Locale) => {
    if (!isLocale(next)) return;
    persistLocaleClient(next);
    document.documentElement.lang = htmlLang(next);
    emit();
  };

  const value = useMemo<Ctx>(
    () => ({
      locale,
      setLocale,
      t: (key) => translate(locale, key),
    }),
    [locale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    return {
      locale: "en" as Locale,
      setLocale: () => undefined,
      t: (key: MessageKey) => catalogs.en[key],
    };
  }
  return ctx;
}
