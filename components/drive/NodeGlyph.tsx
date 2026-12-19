import {
  Archive,
  Book,
  Briefcase,
  Camera,
  Code,
  FileArchive,
  FileAudio,
  FileCode,
  FileIcon,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideoCamera,
  Film,
  Folder,
  Heart,
  Home,
  Image as ImageIcon,
  Music,
  Presentation,
  Star,
} from "lucide-react";
import { folderColorValue, isFolderIcon, type FolderIcon } from "@/lib/folderStyle";

function FolderGlyph({ icon, color }: { icon?: string | null; color?: string | null }) {
  const key: FolderIcon = icon && isFolderIcon(icon) ? icon : "folder";
  const tone = folderColorValue(color);
  const className = `size-4 shrink-0 ${tone ? "" : "text-primary"}`;
  const style = tone ? { color: tone } : undefined;
  switch (key) {
    case "briefcase":
      return <Briefcase className={className} style={style} />;
    case "image":
      return <ImageIcon className={className} style={style} />;
    case "music":
      return <Music className={className} style={style} />;
    case "film":
      return <Film className={className} style={style} />;
    case "archive":
      return <Archive className={className} style={style} />;
    case "heart":
      return <Heart className={className} style={style} />;
    case "star":
      return <Star className={className} style={style} />;
    case "book":
      return <Book className={className} style={style} />;
    case "code":
      return <Code className={className} style={style} />;
    case "home":
      return <Home className={className} style={style} />;
    case "camera":
      return <Camera className={className} style={style} />;
    default:
      return <Folder className={className} style={style} />;
  }
}

function fileKind(name: string, mime = "") {
  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(name)) return "image";
  if (mime.startsWith("video/") || /\.(mp4|webm|ogv|mov|mkv)$/i.test(name)) return "video";
  if (mime.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|flac)$/i.test(name)) return "audio";
  if (mime === "application/pdf" || /\.pdf$/i.test(name)) return "pdf";
  if (/\.(zip|rar|7z|tar|gz|tgz)$/i.test(name)) return "archive";
  if (/\.(xlsx|xls|csv|ods)$/i.test(name)) return "sheet";
  if (/\.(pptx|ppt|odp)$/i.test(name)) return "slides";
  if (/\.(docx|doc|odt|txt|md|rtf)$/i.test(name)) return "text";
  if (mime === "application/json" || mime.startsWith("text/") || /\.(json|js|ts|tsx|jsx|py|css|html|xml|yml|yaml|sh)$/i.test(name)) {
    return /\.(json|js|ts|tsx|jsx|py|css|html|xml|yml|yaml|sh)$/i.test(name) ? "code" : "text";
  }
  return "file";
}

export function NodeGlyph({
  node,
}: {
  node: { kind: "folder" | "file"; name: string; mime?: string; color?: string | null; icon?: string | null };
}) {
  if (node.kind === "folder") return <FolderGlyph icon={node.icon} color={node.color} />;
  const kind = fileKind(node.name, node.mime);
  if (kind === "image") return <FileImage className="size-4 text-primary" />;
  if (kind === "video") return <FileVideoCamera className="size-4 text-primary" />;
  if (kind === "audio") return <FileAudio className="size-4 text-primary" />;
  if (kind === "pdf" || kind === "text") return <FileText className="size-4 text-primary" />;
  if (kind === "archive") return <FileArchive className="size-4 text-primary" />;
  if (kind === "sheet") return <FileSpreadsheet className="size-4 text-primary" />;
  if (kind === "slides") return <Presentation className="size-4 text-primary" />;
  if (kind === "code") return <FileCode className="size-4 text-primary" />;
  return <FileIcon className="size-4 text-muted-foreground" />;
}
