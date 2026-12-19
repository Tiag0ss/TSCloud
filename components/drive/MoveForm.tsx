"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import type { FolderTreeNode } from "@/components/FolderTree";
import { moveDestinations } from "@/components/drive/moveDestinations";
import type { NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function MoveForm({
  nodes,
  tree,
  extraRoots,
  sharedTrees,
  status,
  onError,
  onDone,
  onCancel,
}: {
  nodes: NodeItem[];
  tree: FolderTreeNode | null;
  extraRoots: FolderTreeNode[];
  sharedTrees: FolderTreeNode[];
  status: string;
  onError: (message: string) => void;
  onDone: () => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const destinations = useMemo(
    () => moveDestinations(nodes, tree, extraRoots, sharedTrees, { root: t("root"), home: t("home") }),
    [nodes, tree, extraRoots, sharedTrees, t],
  );
  const [destId, setDestId] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t("moveTo")}</p>
      {destinations.length === 0 ? <p className="text-sm text-muted-foreground">{t("noMoveDest")}</p> : (
        <ul className="max-h-64 overflow-y-auto rounded-lg border">
          {destinations.map((dest) => (
            <li key={dest.id ?? "home"}>
              <button
                type="button"
                className={`flex w-full items-center px-3 py-2 text-left text-sm hover:bg-muted ${destId === dest.id ? "bg-accent font-medium" : ""}`}
                style={{ paddingLeft: 12 + dest.depth * 16 }}
                onClick={() => setDestId(dest.id)}
              >
                {dest.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>{t("cancel")}</Button>
        <Button disabled={busy || destId === undefined || destinations.length === 0} onClick={async () => {
          if (destId === undefined) return;
          setBusy(true);
          for (const node of nodes) {
            const res = await fetch(`/api/nodes/${node.id}`, {
              method: "PATCH",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ parentId: destId }),
            });
            if (!res.ok) {
              setBusy(false);
              onError(res.status === 409 ? t("fileExists") : t("error"));
              return;
            }
          }
          setBusy(false);
          await onDone();
        }}>{t("moveHere")}</Button>
      </div>
    </div>
  );
}
