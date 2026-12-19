import type { DragEvent } from "react";

export const NODE_DRAG = "application/x-tscloud-nodes";

export function setNodeDrag(event: DragEvent, ids: string[]) {
  event.dataTransfer.setData(NODE_DRAG, JSON.stringify(ids));
  event.dataTransfer.effectAllowed = "move";
}

export function readNodeDrag(event: DragEvent) {
  const raw = event.dataTransfer.getData(NODE_DRAG);
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export function hasNodeDrag(event: DragEvent) {
  return Array.from(event.dataTransfer.types).includes(NODE_DRAG);
}
