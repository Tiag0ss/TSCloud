import { Banner, Button, Checkbox, Modal, SearchableSelect, Stack } from "@tiag0ss/tsui";
import { useEffect, useState } from "react";
import { AccountDialog } from "./AccountDialog";
import type { Account, LocaleInfo } from "./bridge";

export function App() {
  const [info, setInfo] = useState<LocaleInfo | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [status, setStatus] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [dialogAccount, setDialogAccount] = useState<Account | null | undefined>(undefined);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [notifications, setNotifications] = useState(true);
  const [maximized, setMaximized] = useState(false);
  const t = (key: string) => info?.messages[key] || key;

  async function refresh() {
    const data = await window.tscloud.list();
    setAccounts(data.accounts);
  }

  useEffect(() => {
    void window.tscloud.locale().then((next) => {
      setInfo(next);
      setNotifications(next.notifications !== false);
      document.documentElement.lang = next.locale === "pt" ? "pt-PT" : next.locale;
    });
    void refresh().catch(() => setStatus("loadFailed"));
    void window.tscloud.maximized().then(setMaximized);
    window.tscloud.onMaximized(setMaximized);
    window.tscloud.onAccountsChanged(() => {
      void refresh();
    });
    window.tscloud.onOptionsOpen(() => setOptionsOpen(true));
    window.tscloud.onNotifications(setNotifications);
    window.tscloud.onSyncStatus(() => {
      void refresh();
    });
  }, []);

  useEffect(() => {
    if (status === "loadFailed" && info) setStatus(info.messages.loadFailed || status);
  }, [info, status]);

  if (!info) return null;

  return (
    <div className="desktop-shell" onClick={() => setMenuOpen(false)}>
      <nav className="menubar" aria-label="TSCloud">
        <div className="menu">
          <Button type="button" variant="ghost" size="sm" onClick={(event) => { event.stopPropagation(); setMenuOpen((open) => !open); }}>
            {t("menuAccount")}
          </Button>
          {menuOpen ? (
            <div className="dropdown">
              <Button type="button" variant="ghost" onClick={() => { setMenuOpen(false); setDialogAccount(null); }}>{t("add")}</Button>
              <Button type="button" variant="ghost" onClick={() => window.tscloud.quit()}>{t("quit")}</Button>
            </div>
          ) : null}
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={() => void window.tscloud.openProgress()}>{t("menuProgress")}</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOptionsOpen(true)}>{t("menuOptions")}</Button>
        <div className="language-select">
          <SearchableSelect
            value={info.locale}
            onChange={async (value) => {
              if (!value) return;
              const next = await window.tscloud.setLocale(String(value));
              setInfo(next);
              document.documentElement.lang = next.locale === "pt" ? "pt-PT" : next.locale;
            }}
            options={info.locales.map((code) => ({ value: code, label: info.labels[code] || code }))}
          />
        </div>
        <div className="window-controls">
          <Button type="button" variant="ghost" size="sm" aria-label={t("minimize")} onClick={() => window.tscloud.minimize()}>–</Button>
          <Button type="button" variant="ghost" size="sm" aria-label={maximized ? t("restore") : t("maximize")} onClick={async () => setMaximized(await window.tscloud.toggleMaximize())}>
            {maximized ? "❐" : "□"}
          </Button>
          <Button type="button" variant="ghost" size="sm" aria-label={t("closeWindow")} onClick={() => window.tscloud.close()}>×</Button>
        </div>
      </nav>
      {status ? <Banner tone="error">{status}</Banner> : <p className="lead">{t("lead")}</p>}
      <Stack gap={3}>
        {!accounts.length ? <p className="lead">{t("empty")}</p> : null}
        {accounts.map((account) => (
          <article className="account-card" key={account.id}>
            <strong>{account.name || account.username}</strong>
            <div className="meta">{account.username} · {account.server} · {account.mode === "folder" ? t("folderMode") : t("driveMode")} · {account.folder}</div>
            <div className="meta">{account.running ? t("active") : account.starting ? t("starting") : t("stopped")}</div>
            {account.running && account.error ? <div className="meta">{t("syncErrors")}</div> : null}
            {account.running && account.busy && account.pending ? <div className="meta">{t("sendingCount").replace("{count}", String(account.pending))}</div> : null}
            <Stack direction="row" gap={2}>
              <Button type="button" size="sm" variant="secondary" disabled={Boolean(account.starting)} onClick={async () => {
                if (account.starting) return;
                setStatus("");
                const result = account.running ? await window.tscloud.stop(account.id) : await window.tscloud.start(account.id);
                if (result && typeof result === "object" && "error" in result && typeof result.error === "string" && result.error) {
                  setStatus(t(result.error));
                }
                await refresh();
              }}>{account.running ? t("stop") : account.starting ? t("starting") : t("start")}</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => window.tscloud.openFolder(account.folder)}>{t("openFolder")}</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => void window.tscloud.openHistory(account.id)}>{t("menuHistory")}</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => setDialogAccount(account)}>{t("edit")}</Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => window.tscloud.openProtected(account.id)}>{t("protectedFolders")}</Button>
              <Button type="button" size="sm" variant="danger" onClick={async () => { await window.tscloud.remove(account.id); await refresh(); }}>{t("remove")}</Button>
            </Stack>
          </article>
        ))}
      </Stack>
      {dialogAccount !== undefined ? (
        <AccountDialog
          account={dialogAccount}
          t={t}
          onClose={() => setDialogAccount(undefined)}
          onSaved={async () => {
            setDialogAccount(undefined);
            await refresh();
          }}
        />
      ) : null}
      <Modal open={optionsOpen} title={t("menuOptions")} onClose={() => setOptionsOpen(false)} closeLabel={t("closeWindow")}>
        <Checkbox
          checked={notifications}
          onChange={async (event) => {
            const result = await window.tscloud.setNotifications(event.target.checked);
            setNotifications(result.notifications);
          }}
          label={t("notifications")}
        />
      </Modal>
    </div>
  );
}
