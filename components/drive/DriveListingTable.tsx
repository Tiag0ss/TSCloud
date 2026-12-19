"use client";

import { DriveListingRow } from "@/components/drive/DriveListingRow";
import { DriveSortHeader } from "@/components/drive/DriveSortHeader";
import type { SortDir, SortKey } from "@/components/drive/sort";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function DriveListingTable({
  username,
  searchingAll,
  rows,
  sortKey,
  sortDir,
  favoriteIds,
  onSort,
  onOpen,
  onEdit,
  onHistory,
  onDialog,
  onField,
  onFavorite,
}: {
  username: string;
  searchingAll: boolean;
  rows: NodeItem[];
  sortKey: SortKey;
  sortDir: SortDir;
  favoriteIds: Set<string>;
  onSort: (column: SortKey) => void;
  onOpen: (node: NodeItem) => void;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  onFavorite: (node: NodeItem) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th className="w-10 px-2 py-2 font-medium">
              <span className="sr-only">{t("favorites")}</span>
            </th>
            <DriveSortHeader label={t("name")} column="name" sortKey={sortKey} sortDir={sortDir} className="px-4 py-2 font-medium" onSort={onSort} />
            {searchingAll ? (
              <DriveSortHeader label={t("location")} column="location" sortKey={sortKey} sortDir={sortDir} className="hidden px-4 py-2 font-medium sm:table-cell" onSort={onSort} />
            ) : null}
            <DriveSortHeader label={t("owner")} column="owner" sortKey={sortKey} sortDir={sortDir} className="hidden px-4 py-2 font-medium sm:table-cell" onSort={onSort} />
            <DriveSortHeader label={t("modified")} column="modified" sortKey={sortKey} sortDir={sortDir} className="hidden px-4 py-2 font-medium sm:table-cell" onSort={onSort} />
            <DriveSortHeader label={t("size")} column="size" sortKey={sortKey} sortDir={sortDir} className="hidden px-4 py-2 font-medium md:table-cell" onSort={onSort} />
            <th className="px-4 py-2 text-right font-medium">{t("actions")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((node) => (
            <DriveListingRow
              key={node.id}
              node={node}
              username={username}
              searchingAll={searchingAll}
              favorite={favoriteIds.has(node.id)}
              onOpen={onOpen}
              onEdit={onEdit}
              onHistory={onHistory}
              onDialog={onDialog}
              onField={onField}
              onFavorite={onFavorite}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
