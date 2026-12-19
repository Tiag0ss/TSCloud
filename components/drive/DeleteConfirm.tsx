"use client";

import { Button } from "@/components/ui/button";
import type { NodeItem } from "@/components/drive/types";
import { useI18n } from "@/lib/i18n/provider";

export function DeleteConfirm({
  nodes,
  status,
  onError,
  onDone,
  onCancel,
}: {
  nodes: NodeItem[];
  status: string;
  onError: () => void;
  onDone: (deleted: NodeItem[]) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const many = nodes.length > 1;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{many ? t("confirmDeleteSelected") : t("confirmDelete")}</p>
      {many ? (
        <p className="font-medium">{nodes.length}</p>
      ) : (
        <p className="font-medium">{nodes[0]?.name}</p>
      )}
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel}>{t("cancel")}</Button>
        <Button variant="destructive" onClick={async () => {
          const deleted: NodeItem[] = [];
          for (const node of nodes) {
            const res = await fetch(`/api/nodes/${node.id}`, { method: "DELETE" });
            if (!res.ok) {
              onError();
              if (deleted.length > 0) await onDone(deleted);
              return;
            }
            deleted.push(node);
          }
          await onDone(deleted);
        }}>{t("delete")}</Button>
      </div>
    </div>
  );
}
