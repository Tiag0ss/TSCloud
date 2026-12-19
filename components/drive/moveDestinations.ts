import type { FolderTreeNode } from "@/components/FolderTree";
import type { NodeItem } from "@/components/drive/types";

export type MoveDest = { id: string | null; label: string; depth: number };

function blockedIds(nodes: NodeItem[]) {
  return new Set(nodes.map((node) => node.id));
}

function collect(
  node: FolderTreeNode,
  depth: number,
  blocked: Set<string>,
  rootLabel: string,
  out: MoveDest[],
) {
  if (blocked.has(node.id) || node.locked) return;
  if (node.shared && node.permission === "read") return;
  const label = !node.parentId && !node.name && !node.grantRoot ? rootLabel : node.name;
  out.push({ id: node.id, label, depth });
  for (const child of node.children) collect(child, depth + 1, blocked, rootLabel, out);
}

export function moveDestinations(
  nodes: NodeItem[],
  tree: FolderTreeNode | null,
  extraRoots: FolderTreeNode[],
  sharedTrees: FolderTreeNode[],
  labels: { root: string; home: string },
): MoveDest[] {
  const blocked = blockedIds(nodes);
  const out: MoveDest[] = [];
  const canHome = nodes.length > 0 && nodes.every((node) => node.kind === "folder" && !node.shared);
  if (canHome) out.push({ id: null, label: labels.home, depth: 0 });
  if (tree) collect(tree, 0, blocked, labels.root, out);
  for (const root of extraRoots) collect(root, 0, blocked, labels.root, out);
  if (nodes.every((node) => node.shared)) {
    for (const root of sharedTrees) collect(root, 0, blocked, labels.root, out);
  }
  return out.filter((dest) => nodes.some((node) => (dest.id === null ? node.parentId !== null : node.parentId !== dest.id)));
}
