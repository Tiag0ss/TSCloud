export type PreviewNode = {
  id: string;
  name: string;
  mime: string;
  size: number;
  access?: "owner" | "read" | "edit";
  sealed?: boolean;
};

export type PreviewKind = "text" | "image" | "pdf" | "audio" | "video" | "office" | "none";

export function previewKind(node: PreviewNode): PreviewKind {
  if (/\.(txt|md|csv|json)$/i.test(node.name) || node.mime.startsWith("text/") || node.mime === "application/json") {
    return "text";
  }
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(node.name) || node.mime.startsWith("image/")) return "image";
  if (/\.pdf$/i.test(node.name) || node.mime === "application/pdf") return "pdf";
  if (/\.(mp3|wav|ogg|m4a)$/i.test(node.name) || node.mime.startsWith("audio/")) return "audio";
  if (/\.(mp4|webm|ogv)$/i.test(node.name) || node.mime.startsWith("video/")) return "video";
  if (/\.(docx|xlsx|pptx)$/i.test(node.name)) return "office";
  return "none";
}

export function canEditFile(node: PreviewNode) {
  return /\.(txt|md|csv|json|docx|xlsx|pptx)$/i.test(node.name);
}

export function isMarkdownFile(node: { name: string; mime?: string }) {
  return /\.md$/i.test(node.name) || node.mime === "text/markdown";
}
