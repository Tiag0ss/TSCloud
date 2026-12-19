"use client";

import { useState } from "react";
import { NodeGlyph } from "@/components/drive/NodeGlyph";
import type { NodeItem } from "@/components/drive/types";
export function isImageNode(node: NodeItem) {
  return node.kind === "file" && (node.mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(node.name));
}

export function FileThumb({ node }: { node: NodeItem }) {
  const [failed, setFailed] = useState(false);
  if (!isImageNode(node) || node.locked || failed) return <NodeGlyph node={node} />;
  return (
    <img
      src={`/api/files/${node.id}`}
      alt=""
      className="size-8 rounded object-cover"
      onError={() => setFailed(true)}
    />
  );
}
