"use client";

import { Button } from "@/components/ui/button";
import { formatSize, formatWhen } from "@/components/drive/format";
import { useI18n } from "@/lib/i18n/provider";

export type AdminUserRow = {
  id: string;
  username: string;
  email: string | null;
  role: "user" | "admin";
  disabled: boolean;
  createdAt: string;
  bytes: number;
  files: number;
  folders: number;
  quotaBytes: number | null;
  totpEnabled: boolean;
};

export function AdminUsersTable({
  users,
  currentUsername,
  onPatch,
  onDelete,
  onReset,
  onQuota,
  onResetTotp,
  onProtected,
}: {
  users: AdminUserRow[];
  currentUsername: string;
  onPatch: (id: string, body: { disabled?: boolean; role?: "user" | "admin" }) => Promise<void>;
  onDelete: (user: AdminUserRow) => void;
  onReset: (user: AdminUserRow) => void;
  onQuota: (user: AdminUserRow) => void;
  onResetTotp: (user: AdminUserRow) => void;
  onProtected: (user: AdminUserRow) => void;
}) {
  const { t, locale } = useI18n();
  if (users.length === 0) return <p className="text-sm text-muted-foreground">{t("loading")}</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full text-sm">
        <thead className="border-b text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">{t("username")}</th>
            <th className="hidden px-4 py-2 font-medium sm:table-cell">{t("email")}</th>
            <th className="px-4 py-2 font-medium">{t("role")}</th>
            <th className="px-4 py-2 font-medium">{t("status")}</th>
            <th className="hidden px-4 py-2 font-medium md:table-cell">{t("storage")}</th>
            <th className="hidden px-4 py-2 font-medium lg:table-cell">{t("created")}</th>
            <th className="px-4 py-2 text-right font-medium">{t("actions")}</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id} className="border-b last:border-0">
              <td className="px-4 py-2.5 font-medium">{user.username}</td>
              <td className="hidden px-4 py-2.5 text-muted-foreground sm:table-cell">{user.email || t("noEmail")}</td>
              <td className="px-4 py-2.5">{user.role === "admin" ? t("roleAdmin") : t("roleUser")}</td>
              <td className="px-4 py-2.5">{user.disabled ? t("statusDisabled") : t("statusActive")}</td>
              <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">
                {formatSize(user.bytes)}{user.quotaBytes === null ? "" : ` / ${formatSize(user.quotaBytes)}`} · {user.files} {t("filesCount").toLocaleLowerCase(locale)}
              </td>
              <td className="hidden px-4 py-2.5 text-muted-foreground lg:table-cell">{formatWhen(user.createdAt, locale)}</td>
              <td className="px-4 py-2.5">
                <div className="flex flex-wrap justify-end gap-1">
                  <Button size="sm" variant="outline" onClick={() => onReset(user)}>{t("resetPassword")}</Button>
                  {user.totpEnabled ? (
                    <Button size="sm" variant="outline" onClick={() => onResetTotp(user)}>{t("resetTwoFactor")}</Button>
                  ) : null}
                  <Button size="sm" variant="outline" onClick={() => onProtected(user)}>{t("protectedFolders")}</Button>
                  <Button size="sm" variant="outline" onClick={() => onQuota(user)}>{t("quota")}</Button>
                  {user.username === currentUsername ? null : (
                    <Button size="sm" variant="outline" onClick={() => void onPatch(user.id, { disabled: !user.disabled })}>
                      {user.disabled ? t("enable") : t("disable")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void onPatch(user.id, { role: user.role === "admin" ? "user" : "admin" })}
                  >
                    {user.role === "admin" ? t("removeAdmin") : t("makeAdmin")}
                  </Button>
                  {user.username === currentUsername ? null : (
                    <Button size="sm" variant="destructive" onClick={() => onDelete(user)}>
                      {t("delete")}
                    </Button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
