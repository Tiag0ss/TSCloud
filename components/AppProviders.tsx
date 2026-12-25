"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "@tiag0ss/tsui";
import { I18nProvider } from "@/lib/i18n/provider";
import { TotpSetupGate } from "@/components/TotpSetupGate";

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider initialLocale="en">
        <TotpSetupGate>{children}</TotpSetupGate>
      </I18nProvider>
    </ThemeProvider>
  );
}
