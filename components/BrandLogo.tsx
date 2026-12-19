"use client";

import { useI18n } from "@/lib/i18n/provider";

function BrandMark({ inverted, size }: { inverted: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden className="shrink-0">
      {inverted ? null : <rect width="64" height="64" rx="16" fill="#0D9488" />}
      <path
        fill="#F8FFFE"
        d="M19.2 46.2c-5.1 0-9.2-3.9-9.2-8.8 0-4.4 3.2-8.1 7.4-8.9C18.6 22.4 23.6 18 29.8 18c5.4 0 10 3.3 11.8 8 1-.4 2.1-.6 3.2-.6 4.5 0 8.2 3.5 8.2 7.8 0 .4 0 .8-.1 1.2 3.1.9 5.3 3.6 5.3 6.9 0 4-3.4 7-7.5 7H19.2Z"
      />
      <path
        fill="#0F766E"
        d="M26.8 34.6h10.4c.9 0 1.6.7 1.6 1.6v6.6c0 .9-.7 1.6-1.6 1.6H26.8c-.9 0-1.6-.7-1.6-1.6v-6.6c0-.9.7-1.6 1.6-1.6Z"
      />
      <path
        fill="none"
        stroke="#0F766E"
        strokeWidth="2.4"
        strokeLinecap="round"
        d="M28.6 34.6v-2.4c0-1.9 1.5-3.4 3.4-3.4s3.4 1.5 3.4 3.4v2.4"
      />
      <circle cx="32" cy="38.6" r="1.5" fill="#F8FFFE" />
      <rect x="31.25" y="38.6" width="1.5" height="3.1" rx="0.7" fill="#F8FFFE" />
    </svg>
  );
}

export function BrandLogo({
  inverted = false,
  markOnly = false,
  size = 32,
  showTagline = false,
}: {
  inverted?: boolean;
  markOnly?: boolean;
  size?: number;
  showTagline?: boolean;
}) {
  const { t } = useI18n();
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <BrandMark inverted={inverted} size={size} />
      {markOnly ? (
        <span className="sr-only">{t("appName")}</span>
      ) : (
        <span className="min-w-0">
          <span className={`block truncate font-semibold tracking-tight ${inverted ? "text-primary-foreground" : ""}`}>
            {t("appName")}
          </span>
          {showTagline ? (
            <span className={`mt-0.5 block truncate text-xs ${inverted ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
              {t("tagline")}
            </span>
          ) : null}
        </span>
      )}
    </span>
  );
}
