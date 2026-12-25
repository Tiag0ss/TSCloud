"use client";

import { useEffect, useState } from "react";
import { Button, Modal } from "@tiag0ss/tsui";
import { AdminCreateUser } from "@/app/admin/_components/AdminCreateUser";
import { AdminProtectedFolders } from "@/app/admin/_components/AdminProtectedFolders";
import { AdminQuotaDialog } from "@/app/admin/_components/AdminQuotaDialog";
import { AdminResetPassword } from "@/app/admin/_components/AdminResetPassword";
import { AdminSettings } from "@/app/admin/_components/AdminSettings";
import { AdminStats, type AdminOverview } from "@/app/admin/_components/AdminStats";
import { AdminTabs } from "@/app/admin/_components/AdminTabs";
import { AdminUsersTable, type AdminUserRow } from "@/app/admin/_components/AdminUsersTable";
import { DeveloperApps } from "@/app/developers/_components/DeveloperApps";
import { useI18n } from "@/lib/i18n/provider";

export type AdminTab = "overview" | "users" | "settings" | "developers";

export function AdminPanel({ username, initialTab = "overview" }: { username: string; initialTab?: AdminTab }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [status, setStatus] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [resetUser, setResetUser] = useState<AdminUserRow | null>(null);
  const [quotaUser, setQuotaUser] = useState<AdminUserRow | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AdminUserRow | null>(null);
  const [pendingTotp, setPendingTotp] = useState<AdminUserRow | null>(null);
  const [protectedUser, setProtectedUser] = useState<AdminUserRow | null>(null);
  const [ready, setReady] = useState(false);

  async function load() {
    const [overviewRes, usersRes] = await Promise.all([fetch("/api/admin/overview"), fetch("/api/admin/users")]);
    const overviewData = await overviewRes.json();
    const usersData = await usersRes.json();
    if (!overviewRes.ok || !usersRes.ok) {
      setStatus(t("error"));
      setReady(true);
      return;
    }
    setOverview(overviewData);
    setUsers(Array.isArray(usersData.users) ? usersData.users : []);
    setStatus("");
    setReady(true);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [overviewRes, usersRes] = await Promise.all([fetch("/api/admin/overview"), fetch("/api/admin/users")]);
      if (cancelled) return;
      const overviewData = await overviewRes.json();
      const usersData = await usersRes.json();
      if (cancelled) return;
      if (!overviewRes.ok || !usersRes.ok) {
        setStatus(t("error"));
        setReady(true);
        return;
      }
      setOverview(overviewData);
      setUsers(Array.isArray(usersData.users) ? usersData.users : []);
      setStatus("");
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [t]);

  async function patchUser(id: string, body: { disabled?: boolean; role?: "user" | "admin"; totp?: false }) {
    const res = await fetch(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatus(data.error === "last_admin" ? t("lastAdmin") : data.error === "self" ? t("cannotDeleteSelf") : t("error"));
      return;
    }
    await load();
  }

  if (!ready) return <p className="px-4 py-8 text-muted-foreground md:px-6">{t("loading")}</p>;

  return (
    <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 md:px-6">
      <p className="text-sm text-muted-foreground">{t("adminLead")}</p>
      <AdminTabs
        tabs={[
          { id: "overview", label: t("adminOverview") },
          { id: "users", label: t("users") },
          { id: "settings", label: t("adminSettings") },
          { id: "developers", label: t("developers") },
        ]}
        active={tab}
        onChange={setTab}
        autoFocus
      />
      {status ? <p className="text-sm text-destructive">{status}</p> : null}
      {tab === "overview" ? <AdminStats overview={overview} /> : null}
      {tab === "users" ? (
        <div className="flex flex-col gap-3">
          <div className="flex justify-end">
            <Button onClick={() => setCreateOpen(true)}>{t("createUser")}</Button>
          </div>
          <AdminUsersTable users={users} currentUsername={username} onPatch={patchUser} onDelete={setPendingDelete} onReset={setResetUser} onQuota={setQuotaUser} onResetTotp={setPendingTotp} onProtected={setProtectedUser} />
        </div>
      ) : null}
      {tab === "settings" ? <AdminSettings /> : null}
      {tab === "developers" ? <DeveloperApps /> : null}
      <AdminCreateUser open={createOpen} onOpenChange={setCreateOpen} onCreated={load} />
      <AdminResetPassword key={resetUser?.id ?? "closed"} user={resetUser} onClose={() => setResetUser(null)} onSaved={load} />
      <AdminQuotaDialog key={quotaUser?.id ?? "closed"} user={quotaUser} onClose={() => setQuotaUser(null)} onSaved={load} />
      <AdminProtectedFolders key={protectedUser?.id ?? "closed"} user={protectedUser} onClose={() => setProtectedUser(null)} />
      <Modal open={pendingDelete !== null} title={t("delete")} closeLabel={t("close")} onClose={() => setPendingDelete(null)}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("confirmDeleteUser")}</p>
          <p className="font-medium">{pendingDelete?.username}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPendingDelete(null)}>{t("cancel")}</Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!pendingDelete) return;
                const res = await fetch(`/api/admin/users/${pendingDelete.id}`, { method: "DELETE" });
                const data = await res.json();
                if (!res.ok) {
                  setStatus(data.error === "last_admin" ? t("lastAdmin") : data.error === "self" ? t("cannotDeleteSelf") : t("error"));
                }
                setPendingDelete(null);
                await load();
              }}
            >
              {t("delete")}
            </Button>
          </div>
        </div>
      </Modal>
      <Modal open={pendingTotp !== null} title={t("resetTwoFactor")} closeLabel={t("close")} onClose={() => setPendingTotp(null)}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t("confirmResetTwoFactor")}</p>
          <p className="font-medium">{pendingTotp?.username}</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPendingTotp(null)}>{t("cancel")}</Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!pendingTotp) return;
                await patchUser(pendingTotp.id, { totp: false });
                setPendingTotp(null);
              }}
            >
              {t("resetTwoFactor")}
            </Button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
