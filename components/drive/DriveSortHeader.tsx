"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import type { SortDir, SortKey } from "@/components/drive/sort";

export function DriveSortHeader({
  label,
  column,
  sortKey,
  sortDir,
  className,
  onSort,
}: {
  label: string;
  column: SortKey;
  sortKey: SortKey;
  sortDir: SortDir;
  className?: string;
  onSort: (column: SortKey) => void;
}) {
  const active = sortKey === column;
  return (
    <th
      className={className}
      aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
    >
      <button type="button" className="inline-flex items-center gap-1" onClick={() => onSort(column)}>
        {label}
        {active ? (sortDir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />) : null}
      </button>
    </th>
  );
}
