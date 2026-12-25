"use client";

import { Star } from "lucide-react";
import { useI18n } from "@/lib/i18n/provider";

export function FavoriteStar({
  active,
  onToggle,
}: {
  active: boolean;
  onToggle: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      aria-label={active ? t("removeFavorite") : t("addFavorite")}
      aria-pressed={active}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <Star className={`size-4 ${active ? "fill-current text-primary" : ""}`} />
    </button>
  );
}
