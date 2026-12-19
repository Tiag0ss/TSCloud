import {
  Archive,
  Book,
  Briefcase,
  Camera,
  Code,
  FileIcon,
  FileSpreadsheet,
  FileText,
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

export function NodeGlyph({
  node,
}: {
  node: { kind: "folder" | "file"; name: string; color?: string | null; icon?: string | null };
}) {
  if (node.kind === "folder") return <FolderGlyph icon={node.icon} color={node.color} />;
  if (/\.(xlsx|csv)$/i.test(node.name)) return <FileSpreadsheet className="size-4 text-primary" />;
  if (/\.pptx$/i.test(node.name)) return <Presentation className="size-4 text-primary" />;
  if (/\.(txt|md|json|docx)$/i.test(node.name)) return <FileText className="size-4 text-primary" />;
  return <FileIcon className="size-4 text-muted-foreground" />;
}
