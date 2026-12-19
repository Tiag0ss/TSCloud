import type { NodeItem } from "@/components/drive/types";

export type SortKey = "name" | "location" | "owner" | "modified" | "size";
export type SortDir = "asc" | "desc";

function nodeLabel(node: NodeItem, rootLabel: string) {
  return node.root || (!node.parentId && !node.name) ? rootLabel : node.name;
}

export function sortNodes(
  nodes: NodeItem[],
  key: SortKey,
  dir: SortDir,
  username: string,
  rootLabel: string,
) {
  const sign = dir === "asc" ? 1 : -1;
  return [...nodes].sort((left, right) => {
    if (left.kind !== right.kind) return left.kind === "folder" ? -1 : 1;
    let cmp = 0;
    if (key === "name") cmp = nodeLabel(left, rootLabel).localeCompare(nodeLabel(right, rootLabel), "pt");
    else if (key === "location") cmp = (left.path || rootLabel).localeCompare(right.path || rootLabel, "pt");
    else if (key === "owner") cmp = (left.ownerName || username).localeCompare(right.ownerName || username, "pt");
    else if (key === "modified") cmp = Date.parse(left.updatedAt) - Date.parse(right.updatedAt);
    else cmp = (left.kind === "file" ? left.size : -1) - (right.kind === "file" ? right.size : -1);
    if (cmp === 0) cmp = nodeLabel(left, rootLabel).localeCompare(nodeLabel(right, rootLabel), "pt");
    return cmp * sign;
  });
}
