"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { UserMenu } from "@/components/UserMenu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AdminCreateUser } from "@/app/admin/_components/AdminCreateUser";
import { AdminHistorySettings } from "@/app/admin/_components/AdminHistorySettings";
import { AdminStats, type AdminOverview } from "@/app/admin/_components/AdminStats";
import { AdminUsersTable, type AdminUserRow } from "@/app/admin/_components/AdminUsersTable";
import { useI18n } from "@/lib/i18n/provider";

export function AdminApp() {
  const { t } = useI18n();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [status, setStatus] = useState("");
  const [pendingDelete, setPendingDelete] = useState<AdminUserRow | null>(null);
  const [ready, setReady] = useState(false);

  async function load() {
    const [authRes, overviewRes, usersRes] = await Promise.all([
      fetch("/api/auth"),
      fetch("/api/admin/overview"),
      fetch("/api/admin/users"),
    ]);
    const auth = await authRes.json();
    if (!auth.user) {
      router.replace("/");
      return;
    }
    if (auth.user.role !== "admin" || overviewRes.status === 403 || usersRes.status === 403) {
      router.replace("/");
      return;
    }
    const overviewData = await overviewRes.json();
    const usersData = await usersRes.json();
    if (!overviewRes.ok || !usersRes.ok) {
      setStatus(t("error"));
      setReady(true);
      return;
    }
    setUsername(auth.user.username);
    setOverview(overviewData);
    setUsers(Array.isArray(usersData.users) ? usersData.users : []);
    setStatus("");
    setReady(true);
  }

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [authRes, overviewRes, usersRes] = await Promise.all([
        fetch("/api/auth"),
        fetch("/api/admin/overview"),
        fetch("/api/admin/users"),
      ]);
      if (cancelled) return;
      const auth = await authRes.json();
      if (!auth.user || auth.user.role !== "admin" || overviewRes.status === 403 || usersRes.status === 403) {
        router.replace("/");
        return;
      }
      const overviewData = await overviewRes.json();
      const usersData = await usersRes.json();
      if (cancelled) return;
      if (!overviewRes.ok || !usersRes.ok) {
        setStatus(t("error"));
        setReady(true);
        return;
      }
      setUsername(auth.user.username);
      setOverview(overviewData);
      setUsers(Array.isArray(usersData.users) ? usersData.users : []);
      setStatus("");
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [router, t]);

  async function patchUser(id: string, body: { disabled?: boolean; role?: "user" | "admin" }) {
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

  if (!ready) return <p className="flex min-h-screen items-center justify-center text-muted-foreground">{t("loading")}</p>;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between border-b px-4 py-3 md:px-6">
        <div>
          <BrandLogo size={28} />
          <h1 className="mt-1 text-lg font-semibold">{t("admin")}</h1>
          <p className="text-sm text-muted-foreground">{t("adminLead")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/" className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm">{t("root")}</Link>
          <UserMenu username={username} isAdmin onLogout={async () => {
            await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
            router.replace("/");
          }} />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8">
        {status ? <p className="text-sm text-destructive">{status}</p> : null}
        <AdminStats overview={overview} />
        <AdminHistorySettings />
        <AdminCreateUser onCreated={load} />
        <AdminUsersTable users={users} currentUsername={username} onPatch={patchUser} onDelete={setPendingDelete} />
      </main>
      <Dialog open={pendingDelete !== null} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("delete")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("confirmDeleteUser")}</p>
          <p className="font-medium">{pendingDelete?.username}</p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>{t("cancel")}</Button>
            <Button
              variant="destructive"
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
        </DialogContent>
      </Dialog>
    </div>
  );
}
