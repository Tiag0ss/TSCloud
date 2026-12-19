"use client";

import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DriveListingRow } from "@/components/drive/DriveListingRow";
import type { DriveDialog, NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function DriveListing({
  username,
  dragging,
  searching,
  searchingAll,
  favoritesView = false,
  sharedView = false,
  folder,
  visible,
  onOpen,
  onEdit,
  onHistory,
  onDialog,
  onField,
  favoriteIds,
  onFavorite,
}: {
  username: string;
  dragging: boolean;
  searching: boolean;
  searchingAll: boolean;
  favoritesView?: boolean;
  sharedView?: boolean;
  folder: NodeItem | null;
  visible: NodeItem[];
  onOpen: (node: NodeItem) => void;
  onEdit: (node: NodeItem) => void;
  onHistory: (node: NodeItem) => void;
  onDialog: (dialog: DriveDialog) => void;
  onField: (value: string) => void;
  favoriteIds: Set<string>;
  onFavorite: (node: NodeItem) => void;
}) {
  const { t } = useI18n();
  return (
    <div className={`mx-4 mb-4 flex-1 overflow-hidden rounded-2xl border bg-card md:mx-6 ${dragging ? "ring-2 ring-primary" : ""}`}>
      {dragging ? <p className="border-b px-4 py-2 text-sm text-muted-foreground">{t("dropHint")}</p> : null}
      {searching ? (
        <div className="px-5 py-12 text-center">
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        </div>
      ) : folder?.locked && !searchingAll ? (
        <div className="flex flex-col items-start gap-3 px-5 py-10">
          <Lock className="size-5 text-muted-foreground" />
          <p>{t("locked")}</p>
          <Button onClick={() => onDialog({ kind: "unlock", node: folder })}>{t("unlock")}</Button>
        </div>
      ) : visible.length === 0 ? (
        <div className="px-5 py-12 text-center">
          <p className="font-medium">{searchingAll ? t("noResults") : favoritesView ? t("favoritesEmpty") : sharedView ? t("sharedEmpty") : t("empty")}</p>
          {!searchingAll && !favoritesView && !sharedView ? <p className="mt-1 text-sm text-muted-foreground">{t("emptyHint")}</p> : null}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground">
              <tr>
                <th className="w-10 px-2 py-2 font-medium">
                  <span className="sr-only">{t("favorites")}</span>
                </th>
                <th className="px-4 py-2 font-medium">{t("name")}</th>
                {searchingAll ? <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("location")}</th> : null}
                <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("owner")}</th>
                <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("modified")}</th>
                <th className="hidden px-4 py-2 font-medium md:table-cell">{t("size")}</th>
                <th className="px-4 py-2 text-right font-medium">{t("actions")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((node) => (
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
      )}
    </div>
  );
}
