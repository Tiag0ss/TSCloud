import { Banner, Button, Stack, Typography } from "@tiag0ss/tsui";
import { useEffect, useState } from "react";
import { ProtectedFolderCard } from "./ProtectedFolderCard";
import type { LocaleInfo, ProtectedFolder } from "./bridge";

const accountId = new URLSearchParams(location.search).get("account") || "";

export function ProtectedPanel() {
  const [info, setInfo] = useState<LocaleInfo | null>(null);
  const [accountName, setAccountName] = useState("");
  const [folders, setFolders] = useState<ProtectedFolder[]>([]);
  const [asking, setAsking] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const t = (key: string) => info?.messages[key] || key;

  async function loadFolders() {
    const result = await window.tscloud.protectedFolders(accountId);
    if (result.error) {
      setFolders([]);
      setStatus(result.error);
      return;
    }
    const seen = new Set<string>();
    setFolders((result.folders || []).filter((folder) => {
      if (seen.has(folder.id)) return false;
      seen.add(folder.id);
      return true;
    }));
  }

  async function boot() {
    const next = await window.tscloud.locale();
    setInfo(next);
    document.documentElement.lang = next.locale === "pt" ? "pt-PT" : next.locale;
    const data = await window.tscloud.list();
    const account = data.accounts.find((item) => item.id === accountId);
    setAccountName(account ? account.name || account.username : "");
    await loadFolders();
    setLoading(false);
  }

  useEffect(() => {
    void boot().catch(() => {
      setStatus("loadFailed");
      setLoading(false);
    });
    window.tscloud.onProtected(() => {
      void loadFolders();
    });
    window.tscloud.onLocale(() => {
      void boot().catch(() => setStatus("loadFailed"));
    });
  }, []);

  const statusText = status && info ? (info.messages[status] || status) : status;

  if (!info) return null;

  return (
    <div className="panel-shell">
      <nav className="menubar" aria-label="TSCloud">
        <strong className="panel-title">{t("protectedFolders")}</strong>
        <div className="window-controls">
          <Button type="button" variant="ghost" size="sm" aria-label={t("closeWindow")} onClick={() => window.close()}>×</Button>
        </div>
      </nav>
      {accountName ? <p className="meta">{accountName}</p> : null}
      <Typography muted>{t("protectedLead")}</Typography>
      {statusText ? <Banner tone="error">{statusText}</Banner> : null}
      <div className="protected-list">
        {!loading && !folders.length && !status ? <p className="lead">{t("protectedEmpty")}</p> : null}
        <Stack gap={3}>
          {folders.map((folder) => (
            <ProtectedFolderCard
              key={folder.id}
              folder={folder}
              accountId={accountId}
              asking={asking === folder.id}
              t={t}
              onAsk={() => {
                setAsking(folder.id);
                setStatus("");
              }}
              onCancel={() => setAsking("")}
              onChanged={async () => {
                setAsking("");
                setStatus("");
                await loadFolders();
              }}
              onError={setStatus}
            />
          ))}
        </Stack>
      </div>
    </div>
  );
}
