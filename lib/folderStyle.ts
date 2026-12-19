export const FOLDER_COLORS = [
  "default",
  "slate",
  "red",
  "orange",
  "amber",
  "green",
  "teal",
  "blue",
  "violet",
  "pink",
] as const;

export const FOLDER_ICONS = [
  "folder",
  "briefcase",
  "image",
  "music",
  "film",
  "archive",
  "heart",
  "star",
  "book",
  "code",
  "home",
  "camera",
] as const;

export type FolderColor = (typeof FOLDER_COLORS)[number];
export type FolderIcon = (typeof FOLDER_ICONS)[number];

export const FOLDER_COLOR_HEX: Record<Exclude<FolderColor, "default">, string> = {
  slate: "#64748b",
  red: "#dc2626",
  orange: "#ea580c",
  amber: "#d97706",
  green: "#16a34a",
  teal: "#0d9488",
  blue: "#2563eb",
  violet: "#7c3aed",
  pink: "#db2777",
};

export function isFolderColor(value: unknown): value is FolderColor {
  return typeof value === "string" && (FOLDER_COLORS as readonly string[]).includes(value);
}

export function isFolderIcon(value: unknown): value is FolderIcon {
  return typeof value === "string" && (FOLDER_ICONS as readonly string[]).includes(value);
}

export function folderColorValue(color: string | null | undefined) {
  if (!color || color === "default" || !isFolderColor(color) || color === "default") return null;
  return FOLDER_COLOR_HEX[color];
}
