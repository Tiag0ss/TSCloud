import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, screen, shell, Tray } from "electron";
import {
  applyAccountAccess,
  clearSessionAccess,
  hasSessionAccess,
  releaseAccountSession,
  sessionItems,
  setSessionAccess,
} from "../lib/access.mjs";
import { lockProtectedFolder, login, snapshot, unlockProtectedFolder } from "../lib/api.mjs";
import { unlockVaultFolder } from "../lib/vaultSession.mjs";
import { loadAccounts, saveAccounts } from "../lib/config.mjs";
import { addHistory, loadHistory } from "../lib/history.mjs";
import { defaultFolder, folderName } from "../lib/paths.mjs";
import { createRuntime } from "../lib/runtime.mjs";
import { isLocale, LOCALE_LABELS, LOCALES, translate } from "../lib/messages.mjs";
import { loadLocale, loadNotifications, saveLocale, saveNotifications } from "../lib/settings.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
let windowRef = null;
let optionsWindow = null;
const historyWindows = new Map();
const protectedWindows = new Map();
let tray = null;
let quitting = false;
let stopped = false;
let locale = "pt";
let notifications = true;

const ACTION_KEYS = {
  download: "syncDownload",
  upload: "syncUpload",
  delete: "syncDelete",
  conflict: "syncConflict",
};

const WINDOW_WIDTH = 760;
const WINDOW_HEIGHT = 720;

function lockWindowSize() {
  if (!windowRef || windowRef.isDestroyed()) return;
  windowRef.setResizable(false);
  windowRef.setMinimumSize(WINDOW_WIDTH, WINDOW_HEIGHT);
  windowRef.setMaximumSize(WINDOW_WIDTH, WINDOW_HEIGHT);
  if (!windowRef.isFullScreen()) windowRef.setSize(WINDOW_WIDTH, WINDOW_HEIGHT);
}

function unlockWindowSize() {
  if (!windowRef || windowRef.isDestroyed()) return;
  windowRef.setMaximumSize(100000, 100000);
  windowRef.setMinimumSize(WINDOW_WIDTH, WINDOW_HEIGHT);
  windowRef.setResizable(true);
}

async function recordSync(event) {
  try {
    const items = await addHistory(event);
    for (const target of BrowserWindow.getAllWindows()) {
      if (!target.isDestroyed()) target.webContents.send("history:changed", items);
    }
    if (!notifications || !Notification.isSupported()) return;
    const action = translate(locale, ACTION_KEYS[event.action] || "syncUpload");
    new Notification({
      title: "TSCloud",
      body: `${event.accountName}: ${action} ${event.path}`,
    }).show();
  } catch {
    /* o histórico não deve interromper a sincronização */
  }
}

const runtime = createRuntime(() => {}, (event) => {
  void recordSync(event);
});

function publicAccount(account, running) {
  return {
    id: account.id,
    server: account.server,
    name: account.name || account.username,
    username: account.username,
    folder: account.folder,
    mode: account.mode,
    running: running.has(account.id),
  };
}

function validServer(server) {
  try {
    const url = new URL(server);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function loginFailure(error) {
  const code = error instanceof Error ? error.message : "";
  if (code === "totp_required") return { error: "totp_required", challenge: error.challenge };
  if (code === "encryption_session") return { error: "encryption" };
  if (
    code === "bad_totp" ||
    code === "too_many" ||
    code === "totp_setup_required" ||
    code === "locked" ||
    code === "disabled" ||
    code === "credentials" ||
    code === "encryption"
  ) {
    return { error: code };
  }
  if (error instanceof TypeError) return { error: "sync" };
  return { error: "login_failed" };
}

function startFailure(error) {
  const code = error instanceof Error ? error.message : "";
  return { error: code === "missing_helper" || code === "mount_failed" ? code : "start_failed" };
}

async function windowExpanded() {
  if (!windowRef || windowRef.isDestroyed()) return false;
  if (windowRef.isFullScreen()) return true;
  if (process.platform !== "linux" && windowRef.isMaximized()) return true;
  let width = 0;
  let height = 0;
  try {
    [width, height] = await windowRef.webContents.executeJavaScript("[window.innerWidth, window.innerHeight]", true);
  } catch {
    [width, height] = windowRef.getContentSize();
  }
  const area = screen.getDisplayMatching(windowRef.getBounds()).workArea;
  return width >= area.width - 48 && height >= area.height - 48;
}

function iconPath() {
  const candidates = [
    path.join(process.resourcesPath || "", "icon.png"),
    path.join(here, "../build/icon.png"),
  ];
  return candidates.find((item) => existsSync(item)) || candidates[1];
}

function releaseWindowSizeSoon() {
  setTimeout(() => {
    if (!windowRef || windowRef.isDestroyed() || !windowRef.isVisible()) return;
    void windowExpanded().then((expanded) => {
      if (!expanded) unlockWindowSize();
    });
  }, 400);
}

function showWindow() {
  if (!windowRef) return;
  lockWindowSize();
  windowRef.show();
  windowRef.focus();
  releaseWindowSizeSoon();
}

function notifyAccountsChanged() {
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send("accounts:changed");
}

async function refreshTray() {
  if (!tray) return;
  tray.setContextMenu(await trayMenu());
}

async function toggleAccount(id) {
  const running = runtime.status().some((item) => item.id === id);
  if (running) {
    await runtime.stop(id);
  } else {
    const account = (await loadAccounts()).find((item) => item.id === id);
    if (account) {
      try {
        await runtime.start(account);
      } catch {
        /* o menu da bandeja volta a mostrar a conta parada */
      }
    }
  }
  await refreshTray();
  notifyAccountsChanged();
}

function panelWindow(width, height) {
  return new BrowserWindow({
    width,
    height,
    minWidth: width,
    minHeight: height,
    maxWidth: width,
    maxHeight: height,
    resizable: false,
    center: true,
    frame: false,
    show: false,
    backgroundColor: "#0f1720",
    autoHideMenuBar: true,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
}

function revealPanel(win) {
  win.setMenuBarVisibility(false);
  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) win.show();
  });
}

function openAccountHistory(id) {
  const existing = historyWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return;
  }
  const win = panelWindow(560, 520);
  historyWindows.set(id, win);
  win.on("closed", () => {
    if (historyWindows.get(id) === win) historyWindows.delete(id);
  });
  revealPanel(win);
  void win.loadFile(path.join(here, "../ui/history.html"), { query: { account: id } });
}

function openProtected(id) {
  const existing = protectedWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    existing.show();
    existing.focus();
    return;
  }
  const win = panelWindow(560, 620);
  protectedWindows.set(id, win);
  win.on("closed", () => {
    if (protectedWindows.get(id) === win) protectedWindows.delete(id);
  });
  revealPanel(win);
  void win.loadFile(path.join(here, "../ui/protected.html"), { query: { account: id } });
}

function notifyProtectedChanged() {
  for (const target of protectedWindows.values()) {
    if (!target.isDestroyed()) target.webContents.send("protected:changed");
  }
}

function openOptions() {
  if (optionsWindow && !optionsWindow.isDestroyed()) {
    optionsWindow.show();
    optionsWindow.focus();
    return;
  }
  optionsWindow = panelWindow(420, 220);
  optionsWindow.on("closed", () => {
    optionsWindow = null;
  });
  revealPanel(optionsWindow);
  void optionsWindow.loadFile(path.join(here, "../ui/options.html"));
}

async function trayMenu() {
  const accounts = await loadAccounts();
  const running = new Set(runtime.status().map((item) => item.id));
  const items = [];
  if (!accounts.length) {
    items.push({ label: translate(locale, "empty"), enabled: false });
  }
  for (const account of accounts) {
    const active = running.has(account.id);
    items.push({
      label: account.name || account.username,
      submenu: [
        {
          label: translate(locale, active ? "stop" : "start"),
          click: () => {
            void toggleAccount(account.id);
          },
        },
        {
          label: translate(locale, "openFolder"),
          click: () => {
            void shell.openPath(account.folder);
          },
        },
        {
          label: translate(locale, "menuHistory"),
          click: () => openAccountHistory(account.id),
        },
        {
          label: translate(locale, "protectedFolders"),
          click: () => openProtected(account.id),
        },
        ...(hasSessionAccess(account.id)
          ? [{
              label: translate(locale, "protectedRevokeSession"),
              click: () => {
                void revokeSessionAccess(account.id);
              },
            }]
          : []),
      ],
    });
  }
  items.push({ type: "separator" });
  items.push({ label: translate(locale, "menuOptions"), click: () => openOptions() });
  items.push({ label: translate(locale, "openApp"), click: () => showWindow() });
  items.push({
    label: translate(locale, "quit"),
    click: () => {
      quitting = true;
      app.quit();
    },
  });
  return Menu.buildFromTemplate(items);
}

function createTray() {
  const image = nativeImage.createFromPath(iconPath());
  if (image.isEmpty()) throw new Error("Ícone do TSCloud em falta.");
  tray = new Tray(image.resize({ width: 22, height: 22 }));
  tray.setToolTip("TSCloud");
  void refreshTray();
  tray.on("click", () => {
    void refreshTray().then(() => tray.popUpContextMenu());
  });
}

function localePayload() {
  return {
    locale,
    locales: LOCALES,
    labels: LOCALE_LABELS,
    notifications,
    messages: Object.fromEntries(
      [
        "title", "add", "lead", "empty", "newAccount", "edit", "editAccount", "passwordKeep", "password_needed", "name", "server", "username", "password", "folder",
        "choose", "folderHint", "mode", "drive", "syncFolder", "cancel", "save", "folderMode", "driveMode",
        "active", "stopped", "start", "stop", "openFolder", "remove", "language", "menuAccount", "menuHistory", "menuOptions", "minimize", "maximize", "restore", "closeWindow",
        "history", "historyEmpty", "notifications", "syncDownload", "syncUpload", "syncDelete", "syncConflict", "quit", "loadFailed", "need_fields",
        "name_taken", "folder_taken", "login_failed", "not_found", "start_failed", "missing_helper", "mount_failed",
        "protectedFolders", "protectedLead", "protectedEmpty", "protectedLocked", "protectedAsk", "protectedAlways",
        "protectedSession", "protectedAlwaysOn", "protectedSessionOn", "protectedRevoke", "protectedRevokeSession",
        "protectedStopAlways", "protectedConfirm", "folderPassword", "bad_password", "too_many", "unlock_failed", "sync",
        "totp", "totp_required", "totp_setup_required", "bad_totp",
        "credentials", "locked", "disabled", "encryption", "continue", "recoveryCode",
        "useRecoveryCode", "useAuthenticatorCode", "showPassword", "hidePassword",
      ].map((key) => [key, translate(locale, key)]),
    ),
  };
}

async function createWindow() {
  windowRef = new BrowserWindow({
    width: WINDOW_WIDTH,
    height: WINDOW_HEIGHT,
    minWidth: WINDOW_WIDTH,
    minHeight: WINDOW_HEIGHT,
    maxWidth: WINDOW_WIDTH,
    maxHeight: WINDOW_HEIGHT,
    resizable: false,
    center: true,
    show: false,
    frame: false,
    backgroundColor: "#0f1720",
    autoHideMenuBar: true,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(here, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  windowRef.setMenuBarVisibility(false);
  const sendMaximized = () => {
    if (!windowRef || windowRef.isDestroyed()) return;
    void windowExpanded().then((expanded) => {
      if (!windowRef || windowRef.isDestroyed()) return;
      windowRef.webContents.send("window:maximized", expanded);
    });
  };
  windowRef.on("maximize", sendMaximized);
  windowRef.on("unmaximize", sendMaximized);
  windowRef.on("enter-full-screen", sendMaximized);
  windowRef.on("leave-full-screen", sendMaximized);
  windowRef.on("resize", sendMaximized);
  windowRef.on("close", (event) => {
    if (quitting) return;
    event.preventDefault();
    lockWindowSize();
    windowRef.hide();
  });
  await windowRef.loadFile(path.join(here, "../ui/index.html"));
}

ipcMain.handle("accounts:list", async () => {
  const accounts = await loadAccounts();
  const running = new Set(runtime.status().map((item) => item.id));
  return { accounts: accounts.map((account) => publicAccount(account, running)) };
});

ipcMain.handle("accounts:add", async (_event, payload) => {
  const name = folderName(payload?.name);
  const server = String(payload?.server || "").replace(/\/$/, "");
  const username = String(payload?.username || "").trim();
  const password = String(payload?.password || "");
  const totp = String(payload?.totp || "");
  const challenge = String(payload?.challenge || "");
  const folder = path.resolve(String(payload?.folder || "").trim() || defaultFolder(name));
  const mode = payload?.mode === "folder" ? "folder" : "drive";
  if (!name || !validServer(server) || !username || (!password && !challenge)) return { error: "need_fields" };
  let session;
  try {
    session = await login(server, username, password, name, challenge ? { challenge, totp } : {});
  } catch (error) {
    return loginFailure(error);
  }
  const accounts = await loadAccounts();
  if (accounts.some((account) => (account.name || account.username) === name)) return { error: "name_taken" };
  if (accounts.some((account) => account.folder === folder)) return { error: "folder_taken" };
  const account = { id: randomUUID(), name, server, username, token: session.token, folder, mode, folderUnlocks: [] };
  accounts.push(account);
  await saveAccounts(accounts);
  try {
    await runtime.start(account);
  } catch (error) {
    await runtime.stop(account.id);
    await saveAccounts((await loadAccounts()).filter((item) => item.id !== account.id));
    await refreshTray();
    return startFailure(error);
  }
  await refreshTray();
  return { ok: true };
});

ipcMain.handle("accounts:update", async (_event, payload) => {
  const id = String(payload?.id || "");
  const name = folderName(payload?.name);
  const server = String(payload?.server || "").replace(/\/$/, "");
  const username = String(payload?.username || "").trim();
  const password = String(payload?.password || "");
  const totp = String(payload?.totp || "");
  const challenge = String(payload?.challenge || "");
  const folder = path.resolve(String(payload?.folder || "").trim() || defaultFolder(name));
  const mode = payload?.mode === "folder" ? "folder" : "drive";
  if (!id || !name || !validServer(server) || !username) return { error: "need_fields" };
  const accounts = await loadAccounts();
  const index = accounts.findIndex((account) => account.id === id);
  if (index < 0) return { error: "not_found" };
  if (accounts.some((account) => account.id !== id && (account.name || account.username) === name)) return { error: "name_taken" };
  if (accounts.some((account) => account.id !== id && account.folder === folder)) return { error: "folder_taken" };
  const current = accounts[index];
  const authChanged = server !== current.server || username !== current.username;
  if ((authChanged || password) && !password && !challenge) return { error: "password_needed" };
  let token = current.token;
  if (password || challenge) {
    try {
      const session = await login(server, username, password, name, challenge ? { challenge, totp } : {});
      token = session.token;
    } catch (error) {
      return loginFailure(error);
    }
  }
  const wasRunning = runtime.status().some((item) => item.id === id);
  if (wasRunning) await runtime.stop(id);
  const account = { ...current, name, server, username, token, folder, mode };
  accounts[index] = account;
  await saveAccounts(accounts);
  if (wasRunning) {
    try {
      await runtime.start(account);
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      await refreshTray();
      notifyAccountsChanged();
      return { error: code === "missing_helper" || code === "mount_failed" ? code : "start_failed" };
    }
  }
  await refreshTray();
  notifyAccountsChanged();
  return { ok: true };
});

ipcMain.handle("accounts:remove", async (_event, id) => {
  const account = (await loadAccounts()).find((item) => item.id === id);
  if (account) await releaseAccountSession(account);
  await runtime.stop(String(id || ""));
  const accounts = (await loadAccounts()).filter((account) => account.id !== id);
  await saveAccounts(accounts);
  await refreshTray();
  return { ok: true };
});

ipcMain.handle("accounts:start", async (_event, id) => {
  const account = (await loadAccounts()).find((item) => item.id === id);
  if (!account) return { error: "not_found" };
  try {
    await runtime.start(account);
    await refreshTray();
    return { ok: true };
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    await refreshTray();
    return { error: code === "missing_helper" || code === "mount_failed" ? code : "start_failed" };
  }
});

ipcMain.handle("accounts:stop", async (_event, id) => {
  await runtime.stop(String(id || ""));
  await refreshTray();
  return { ok: true };
});

async function restartAccount(account) {
  const wasRunning = runtime.status().some((item) => item.id === account.id);
  if (wasRunning) await runtime.stop(account.id);
  if (wasRunning) await runtime.start(account);
  await refreshTray();
  notifyAccountsChanged();
  notifyProtectedChanged();
}

async function revokeSessionAccess(accountId) {
  const account = (await loadAccounts()).find((item) => item.id === accountId);
  if (!account) return { error: "not_found" };
  await releaseAccountSession(account);
  try {
    if (runtime.status().some((item) => item.id === account.id)) await restartAccount(account);
    else {
      await applyAccountAccess(account);
      await refreshTray();
      notifyProtectedChanged();
    }
  } catch {
    return { error: "start_failed" };
  }
  return { ok: true };
}

ipcMain.handle("protected:open", async (_event, id) => {
  const accountId = String(id || "");
  const account = (await loadAccounts()).find((item) => item.id === accountId);
  if (!account) return { error: "not_found" };
  openProtected(accountId);
  return { ok: true };
});

ipcMain.handle("protected:list", async (_event, id) => {
  const account = (await loadAccounts()).find((item) => item.id === String(id || ""));
  if (!account) return { error: "not_found" };
  try {
    const folders = await applyAccountAccess(account);
    const saved = new Set((account.folderUnlocks || []).map((item) => item.id));
    const session = new Set(sessionItems(account.id).map((item) => item.id));
    return {
      folders: folders.map((item) => ({
        id: item.id,
        path: item.path,
        access: saved.has(item.id) ? "always" : session.has(item.id) ? "session" : "none",
        unlocked: Boolean(item.unlocked),
      })),
    };
  } catch {
    return { error: "sync" };
  }
});

ipcMain.handle("protected:grant", async (_event, payload) => {
  const id = String(payload?.id || "");
  const folderId = String(payload?.folderId || "");
  const password = String(payload?.password || "");
  const persist = payload?.persist === true;
  if (!id || !folderId || !password) return { error: "need_fields" };
  const accounts = await loadAccounts();
  const index = accounts.findIndex((item) => item.id === id);
  if (index < 0) return { error: "not_found" };
  try {
    const snap = await snapshot(accounts[index], 0);
    const folder = (Array.isArray(snap.protected) ? snap.protected : []).find((item) => item.id === folderId);
    if (!folder) return { error: "not_found" };
    await unlockVaultFolder(accounts[index], folder, password, unlockProtectedFolder);
  } catch (error) {
    const code = error instanceof Error ? error.message : "";
    return { error: code === "bad_password" || code === "too_many" ? code : "unlock_failed" };
  }
  if (persist) {
    clearSessionAccess(id, folderId);
    const unlocks = (accounts[index].folderUnlocks || []).filter((item) => item.id !== folderId);
    unlocks.push({ id: folderId, password });
    accounts[index] = { ...accounts[index], folderUnlocks: unlocks };
    await saveAccounts(accounts);
  } else {
    setSessionAccess(id, folderId, password);
    accounts[index] = {
      ...accounts[index],
      folderUnlocks: (accounts[index].folderUnlocks || []).filter((item) => item.id !== folderId),
    };
    await saveAccounts(accounts);
  }
  try {
    await restartAccount(accounts[index]);
  } catch {
    return { error: "start_failed" };
  }
  return { ok: true };
});

ipcMain.handle("protected:drop", async (_event, payload) => {
  const id = String(payload?.id || "");
  const folderId = String(payload?.folderId || "");
  if (!id || !folderId) return { error: "need_fields" };
  const accounts = await loadAccounts();
  const index = accounts.findIndex((item) => item.id === id);
  if (index < 0) return { error: "not_found" };
  try {
    await lockProtectedFolder(accounts[index], folderId);
  } catch {
    return { error: "unlock_failed" };
  }
  clearSessionAccess(id, folderId);
  accounts[index] = {
    ...accounts[index],
    folderUnlocks: (accounts[index].folderUnlocks || []).filter((item) => item.id !== folderId),
  };
  await saveAccounts(accounts);
  try {
    await restartAccount(accounts[index]);
  } catch {
    return { error: "start_failed" };
  }
  return { ok: true };
});

ipcMain.handle("folder:default", async (_event, name) => defaultFolder(String(name || "")));

ipcMain.handle("locale:get", async () => localePayload());

ipcMain.handle("locale:set", async (_event, next) => {
  if (!isLocale(next)) return localePayload();
  locale = next;
  await saveLocale(locale);
  await refreshTray();
  for (const target of BrowserWindow.getAllWindows()) {
    if (!target.isDestroyed()) target.webContents.send("locale:changed");
  }
  return localePayload();
});

ipcMain.handle("history:list", async (_event, accountId) => loadHistory(typeof accountId === "string" ? accountId : ""));

ipcMain.handle("notifications:set", async (_event, enabled) => {
  notifications = Boolean(enabled);
  await saveNotifications(notifications);
  for (const target of BrowserWindow.getAllWindows()) {
    if (!target.isDestroyed()) target.webContents.send("notifications:changed", notifications);
  }
  return { notifications };
});

ipcMain.handle("dialog:folder", async () => {
  const result = await dialog.showOpenDialog(windowRef, { properties: ["openDirectory", "createDirectory"] });
  return result.canceled ? "" : result.filePaths[0];
});

ipcMain.handle("app:quit", async () => {
  quitting = true;
  app.quit();
  return { ok: true };
});

ipcMain.handle("window:minimize", async () => {
  if (!windowRef) return { ok: true };
  if (process.platform === "linux") {
    lockWindowSize();
    windowRef.hide();
    return { ok: true };
  }
  windowRef.minimize();
  return { ok: true };
});

ipcMain.handle("window:toggle-maximize", async () => {
  if (!windowRef) return false;
  const expanded = await windowExpanded();
  if (process.platform === "linux") {
    // Hyprland treats a maximize request as a toggle of its own maximize mode.
    if (expanded) {
      windowRef.setFullScreen(false);
      windowRef.unmaximize();
    } else {
      unlockWindowSize();
      await new Promise((resolve) => setTimeout(resolve, 200));
      windowRef.maximize();
      await new Promise((resolve) => setTimeout(resolve, 180));
      if (!(await windowExpanded())) windowRef.setFullScreen(true);
    }
  } else if (expanded) {
    windowRef.unmaximize();
  } else {
    windowRef.maximize();
  }
  await new Promise((resolve) => setTimeout(resolve, 180));
  return windowExpanded();
});

ipcMain.handle("window:close", async () => {
  windowRef?.close();
  return { ok: true };
});

ipcMain.handle("window:maximized", async () => windowExpanded());

ipcMain.handle("folder:open", async (_event, folder) => {
  if (typeof folder === "string" && folder) await shell.openPath(folder);
  return { ok: true };
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  locale = await loadLocale(app.getLocale());
  notifications = await loadNotifications();
  const accounts = await loadAccounts();
  for (const account of accounts) {
    try {
      await runtime.start(account);
    } catch {
      /* a janela mostra o estado parado */
    }
  }
  createTray();
  await createWindow();
  showWindow();
});

app.on("activate", () => showWindow());

app.on("before-quit", (event) => {
  quitting = true;
  if (stopped) return;
  event.preventDefault();
  loadAccounts()
    .then(async (accounts) => {
      for (const account of accounts) await releaseAccountSession(account);
      await runtime.stopAll();
    })
    .finally(() => {
      stopped = true;
      app.quit();
    });
});
