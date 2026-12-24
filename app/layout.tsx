import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import Script from "next/script";
import { connection } from "next/server";
import { SessionIdleGuard } from "@/components/SessionIdleGuard";
import { TotpSetupGate } from "@/components/TotpSetupGate";
import ThemeRuntime from "@/components/ThemeRuntime";
import { I18nProvider } from "@/lib/i18n/provider";
import { THEME_EARLY_APPLY_SCRIPT } from "@/lib/theme";
import "./globals.css";
import "./themePalettes.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "TSCloud",
  description: "Local file hosting, sharing and editing.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  await connection();
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-background font-sans text-foreground">
        <Script id="theme-early" strategy="beforeInteractive" nonce={nonce}>{THEME_EARLY_APPLY_SCRIPT}</Script>
        <ThemeRuntime />
        <SessionIdleGuard />
        <I18nProvider initialLocale="en">
          <TotpSetupGate>{children}</TotpSetupGate>
        </I18nProvider>
      </body>
    </html>
  );
}
