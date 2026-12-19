import type { MessageKey } from "@/lib/i18n/messages";

export const FILE_TYPES: { ext: string; label: MessageKey }[] = [
  { ext: ".txt", label: "newText" },
  { ext: ".md", label: "newMarkdown" },
  { ext: ".csv", label: "newCsv" },
  { ext: ".json", label: "newJson" },
  { ext: ".docx", label: "newWord" },
  { ext: ".xlsx", label: "newSheet" },
  { ext: ".pptx", label: "newSlides" },
];
