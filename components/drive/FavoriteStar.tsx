"use client";

import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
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
    <Button
      type="button"
      size="icon-sm"
      variant="ghost"
      aria-label={active ? t("removeFavorite") : t("addFavorite")}
      aria-pressed={active}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <Star className={`size-4 ${active ? "fill-current text-primary" : "text-muted-foreground"}`} />
    </Button>
  );
}
