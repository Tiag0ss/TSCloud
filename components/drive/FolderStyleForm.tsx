"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NodeGlyph } from "@/components/drive/NodeGlyph";
import type { NodeItem } from "@/components/drive/types";
import { FOLDER_COLOR_HEX, FOLDER_COLORS, FOLDER_ICONS, type FolderColor, type FolderIcon } from "@/lib/folderStyle";
import { useI18n } from "@/lib/i18n/provider";

const COLOR_LABEL = {
  default: "colorDefault",
  slate: "colorSlate",
  red: "colorRed",
  orange: "colorOrange",
  amber: "colorAmber",
  green: "colorGreen",
  teal: "colorTeal",
  blue: "colorBlue",
  violet: "colorViolet",
  pink: "colorPink",
} as const;

const ICON_LABEL = {
  folder: "iconFolder",
  briefcase: "iconBriefcase",
  image: "iconImage",
  music: "iconMusic",
  film: "iconFilm",
  archive: "iconArchive",
  heart: "iconHeart",
  star: "iconStar",
  book: "iconBook",
  code: "iconCode",
  home: "iconHome",
  camera: "iconCamera",
} as const;

export function FolderStyleForm({
  node,
  onDone,
  onError,
}: {
  node: NodeItem;
  onDone: () => Promise<void>;
  onError: () => void;
}) {
  const { t } = useI18n();
  const [color, setColor] = useState<FolderColor>(
    node.color && (FOLDER_COLORS as readonly string[]).includes(node.color) ? (node.color as FolderColor) : "default",
  );
  const [icon, setIcon] = useState<FolderIcon>(
    node.icon && (FOLDER_ICONS as readonly string[]).includes(node.icon) ? (node.icon as FolderIcon) : "folder",
  );
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        const res = await fetch(`/api/nodes/${node.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            color: color === "default" ? null : color,
            icon: icon === "folder" ? null : icon,
          }),
        });
        setBusy(false);
        if (!res.ok) {
          onError();
          return;
        }
        await onDone();
      }}
    >
      <div className="flex items-center gap-2">
        <NodeGlyph node={{ kind: "folder", name: node.name, color, icon }} />
        <p className="font-medium">{node.name}</p>
      </div>
      <div>
        <p className="mb-2 text-sm text-muted-foreground">{t("folderColor")}</p>
        <div className="flex flex-wrap gap-2">
          {FOLDER_COLORS.map((item) => (
            <button
              key={item}
              type="button"
              aria-label={t(COLOR_LABEL[item])}
              aria-pressed={color === item}
              className={`size-7 rounded-full border ${color === item ? "ring-2 ring-ring ring-offset-2" : ""}`}
              style={{ background: item === "default" ? "var(--primary)" : FOLDER_COLOR_HEX[item] }}
              onClick={() => setColor(item)}
            />
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-sm text-muted-foreground">{t("folderIcon")}</p>
        <div className="grid grid-cols-6 gap-2">
          {FOLDER_ICONS.map((item) => (
            <button
              key={item}
              type="button"
              aria-label={t(ICON_LABEL[item])}
              aria-pressed={icon === item}
              className={`flex size-9 items-center justify-center rounded-lg border ${icon === item ? "bg-accent" : "hover:bg-muted"}`}
              onClick={() => setIcon(item)}
            >
              <NodeGlyph node={{ kind: "folder", name: node.name, color, icon: item }} />
            </button>
          ))}
        </div>
      </div>
      <Button type="submit" disabled={busy}>{busy ? t("saving") : t("save")}</Button>
    </form>
  );
}
