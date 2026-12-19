"use client";

import { File } from "lucide-react";
import type { NodeItem } from "@/components/drive/types";

export function SharedFileList({
  items,
  onOpen,
}: {
  items: NodeItem[];
  onOpen: (node: NodeItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-left text-sm hover:bg-muted"
          onClick={() => onOpen(item)}
        >
          <File className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">{item.name}</span>
        </button>
      ))}
    </div>
  );
}
