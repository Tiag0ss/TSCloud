import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full bg-background font-sans text-foreground">
        <Script id="theme-early" strategy="beforeInteractive">{THEME_EARLY_APPLY_SCRIPT}</Script>
        <ThemeRuntime />
        <I18nProvider initialLocale="en">{children}</I18nProvider>
      </body>
    </html>
  );
}
