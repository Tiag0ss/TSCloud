"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { NodeGlyph } from "@/components/drive/NodeGlyph";
import type { NodeItem } from "@/components/drive/types";
import { fetchVaultFile } from "@/lib/vaultClient";

export function isImageNode(node: NodeItem) {
  return node.kind === "file" && (node.mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(node.name));
}

export function FileThumb({ node }: { node: NodeItem }) {
  const [failed, setFailed] = useState(false);
  const [src, setSrc] = useState(node.sealed ? "" : `/api/files/${node.id}`);

  useEffect(() => {
    if (!node.sealed || !isImageNode(node)) return;
    let cancelled = false;
    let created = "";
    void fetchVaultFile(node.id, null)
      .then((bytes) => {
        if (cancelled) return;
        created = URL.createObjectURL(new Blob([bytes], { type: node.mime }));
        setSrc(created);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [node]);

  if (!isImageNode(node) || node.locked || failed || !src) return <NodeGlyph node={node} />;
  return (
    <Image
      src={src}
      alt=""
      width={32}
      height={32}
      unoptimized
      className="size-8 rounded object-cover"
      onError={() => setFailed(true)}
    />
  );
}
