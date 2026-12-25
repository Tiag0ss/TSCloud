"use client";

import { useEffect, useState } from "react";
import { Button, Modal } from "@tiag0ss/tsui";
import type { AdminUserRow } from "@/app/admin/_components/AdminUsersTable";
import { useI18n } from "@/lib/i18n/provider";

type ProtectedFolder = { id: string; name: string; path: string; vault?: boolean };

export function AdminProtectedFolders({
  user,
  onClose,
}: {
  user: AdminUserRow | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [folders, setFolders] = useState<ProtectedFolder[] | null>(null);
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void fetch(`/api/admin/users/${user.id}/protected`)
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setStatus(t("error"));
          setFolders([]);
          return;
        }
        setFolders(Array.isArray(data.folders) ? data.folders : []);
      })
      .catch(() => {
        if (!cancelled) {
          setStatus(t("error"));
          setFolders([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, t]);

  return (
    <Modal open={user !== null} title={t("protectedFolders")} size="lg" closeLabel={t("close")} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t("protectedFoldersLead")}</p>
        <p className="font-medium">{user?.username}</p>
        {folders === null ? <p className="text-sm text-muted-foreground">{t("loading")}</p> : null}
        {folders && folders.length === 0 ? <p className="text-sm text-muted-foreground">{t("protectedFoldersEmpty")}</p> : null}
        {status ? <p className="text-sm text-destructive">{status}</p> : null}
        <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
          {(folders ?? []).map((folder) => (
            <li key={folder.id} className="flex items-start justify-between gap-3 rounded-xl border px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{folder.name}</p>
                <p className="truncate text-xs text-muted-foreground">{folder.path}</p>
              </div>
              {folder.vault ? (
                <p className="max-w-40 text-right text-xs text-muted-foreground">{t("vaultUnrecoverable")}</p>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyId === folder.id}
                  onClick={async () => {
                    setBusyId(folder.id);
                    setStatus("");
                    const res = await fetch(`/api/admin/nodes/${folder.id}`, { method: "PATCH" });
                    setBusyId("");
                    if (!res.ok) {
                      setStatus(t("error"));
                      return;
                    }
                    setFolders((prev) => (prev ?? []).filter((item) => item.id !== folder.id));
                  }}
                >
                  {t("resetFolderPassword")}
                </Button>
              )}
            </li>
          ))}
        </ul>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>{t("cancel")}</Button>
        </div>
      </div>
    </Modal>
  );
}
