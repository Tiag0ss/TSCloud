import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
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
let progressWindow = null;
let tray = null;
let lastSync = { pending: 0, busy: false, error: false, items: [], accounts: [] };
let quitting = false;
let stopped = false;
let locale = "pt";
let notifications = true;
const launchedAppImage = process.env.APPIMAGE || "";
const launchedAppImageMtime = appImageMtime(launchedAppImage);

function appImageMtime(file) {
  if (!file) return 0;
  try {
    return statSync(file).mtimeMs;
  } catch {
    return 0;
  }
}

function scheduleAppImageRelaunch(appImage) {
  const env = { ...process.env };
  delete env.APPDIR;
  delete env.APPIMAGE;
  delete env.OWD;
  delete env.ARGV0;
  delete env.LD_LIBRARY_PATH;
  const child = spawn(
    "/bin/sh",
    ["-c", 'while kill -0 "$1" 2>/dev/null; do sleep 0.1; done; exec "$2" --no-sandbox', "tscloud-relaunch", String(process.pid), appImage],
    { detached: true, stdio: "ignore", cwd: "/", env },
  );
  child.unref();
}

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
}, (status) => {
  lastSync = status;
  void refreshTrayStatus();
  for (const target of BrowserWindow.getAllWindows()) {
    if (!target.isDestroyed()) target.webContents.send("sync:changed", status);
  }
  notifyAccountsChanged();
});

function publicAccount(account, running, starting) {
  const sync = lastSync.accounts.find((item) => item.accountId === account.id);
  return {
    id: account.id,
    server: account.server,
    name: account.name || account.username,
    username: account.username,
    folder: account.folder,
    mode: account.mode,
    running: running.has(account.id),
    starting: starting.has(account.id),
    pending: sync?.pending || 0,
    busy: Boolean(sync?.busy),
    error: Boolean(sync?.error),
  };
}

function fill(key, values) {
  return translate(locale, key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
}

function trayTooltip() {
  if (lastSync.error) {
    const failed = (lastSync.items || []).find((item) => item.status === "error");
    if (failed?.path) return fill("trayErrorDetail", { path: failed.path });
    return translate(locale, "trayError");
  }
  if (lastSync.busy || lastSync.pending) return fill("traySyncing", { count: lastSync.pending || lastSync.items.length });
  return translate(locale, "trayIdle");
}

function trayImage() {
  const image = nativeImage.createFromPath(iconPath()).resize({ width: 22, height: 22 });
  if (!lastSync.busy && !lastSync.pending && !lastSync.error) return image;
  const bitmap = Buffer.from(image.toBitmap());
  const size = 22;
  const color = lastSync.error ? [220, 70, 70, 255] : [70, 160, 230, 255];
  for (let y = 15; y < 21; y += 1) {
    for (let x = 15; x < 21; x += 1) {
      const dx = x - 18;
      const dy = y - 18;
      if (dx * dx + dy * dy > 8) continue;
      const offset = (y * size + x) * 4;
      bitmap[offset] = color[2];
      bitmap[offset + 1] = color[1];
      bitmap[offset + 2] = color[0];
      bitmap[offset + 3] = color[3];
    }
  }
  return nativeImage.createFromBitmap(bitmap, { width: size, height: size });
}

async function refreshTrayStatus() {
  if (!tray) return;
  tray.setToolTip(trayTooltip());
  try {
    tray.setImage(trayImage());
  } catch {
    /* o ícone base continua visível se o bitmap falhar */
  }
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
  if (error instanceof TypeError) return { error: "sync" };
  const code = error instanceof Error ? error.message : "";
  if (code === "missing_helper" || code === "mount_failed" || code === "sync") return { error: code };
  if (error && (error.code === "ENOTCONN" || error.code === "EIO")) return { error: "mount_failed" };
  return { error: "start_failed" };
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
    skipTaskbar: false,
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

function showPanel(win) {
  if (!win || win.isDestroyed()) return;
  win.setMenuBarVisibility(false);
  win.show();
  win.moveTop();
  win.focus();
}

function revealPanel(win) {
  win.setMenuBarVisibility(false);
  const show = () => showPanel(win);
  win.once("ready-to-show", show);
  win.webContents.once("did-finish-load", show);
}

async function presentPanel(win, file, options) {
  revealPanel(win);
  await win.loadFile(file, options);
  showPanel(win);
}

function openAccountHistory(id) {
  const existing = historyWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    showPanel(existing);
    return;
  }
  const win = panelWindow(560, 520);
  historyWindows.set(id, win);
  win.on("closed", () => {
    if (historyWindows.get(id) === win) historyWindows.delete(id);
  });
  void presentPanel(win, path.join(here, "../ui/history.html"), { query: { account: id } });
}

function openProtected(id) {
  const existing = protectedWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    showPanel(existing);
    return;
  }
  const win = panelWindow(560, 620);
  protectedWindows.set(id, win);
  win.on("closed", () => {
    if (protectedWindows.get(id) === win) protectedWindows.delete(id);
  });
  void presentPanel(win, path.join(here, "../ui/protected.html"), { query: { account: id } });
}

function notifyProtectedChanged() {
  for (const target of protectedWindows.values()) {
    if (!target.isDestroyed()) target.webContents.send("protected:changed");
  }
}

function openProgress() {
  if (progressWindow && !progressWindow.isDestroyed()) {
    showPanel(progressWindow);
    return;
  }
  progressWindow = panelWindow(560, 520);
  progressWindow.on("closed", () => {
    progressWindow = null;
  });
  void presentPanel(progressWindow, path.join(here, "../ui/progress.html"));
}

async function openActiveDrive() {
  const accounts = await loadAccounts();
  const running = new Set(runtime.status().map((item) => item.id));
  const starting = new Set(runtime.starting());
  const account = accounts.find((item) => running.has(item.id)) || accounts.find((item) => starting.has(item.id)) || accounts[0];
  if (account?.folder) await shell.openPath(account.folder);
  else showWindow();
}

function openOptions() {
  if (optionsWindow && !optionsWindow.isDestroyed()) {
    showPanel(optionsWindow);
    return;
  }
  optionsWindow = panelWindow(420, 220);
  optionsWindow.on("closed", () => {
    optionsWindow = null;
  });
  void presentPanel(optionsWindow, path.join(here, "../ui/options.html"));
}

async function trayMenu() {
  const accounts = await loadAccounts();
  const running = new Set(runtime.status().map((item) => item.id));
  const starting = new Set(runtime.starting());
  const items = [];
  if (!accounts.length) {
    items.push({ label: translate(locale, "empty"), enabled: false });
  }
  for (const account of accounts) {
    const active = running.has(account.id);
    const pending = starting.has(account.id);
    items.push({
      label: account.name || account.username,
      submenu: [
        {
          label: translate(locale, pending ? "starting" : active ? "stop" : "start"),
          enabled: !pending,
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
  items.push({ label: translate(locale, "menuProgress"), click: () => openProgress() });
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
  tray.setToolTip(trayTooltip());
  void refreshTray();
  void refreshTrayStatus();
  tray.on("click", () => {
    void openActiveDrive();
  });
  tray.on("right-click", () => {
    void trayMenu().then((menu) => {
      tray?.popUpContextMenu(menu);
    });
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
        "active", "stopped", "starting", "start", "stop", "openFolder", "remove", "language", "menuAccount", "menuHistory", "menuOptions", "minimize", "maximize", "restore", "closeWindow",
        "history", "historyEmpty", "notifications", "syncDownload", "syncUpload", "syncDelete", "syncConflict", "quit", "loadFailed", "need_fields",
        "name_taken", "folder_taken", "login_failed", "not_found", "start_failed", "missing_helper", "mount_failed",
        "protectedFolders", "protectedLead", "protectedEmpty", "protectedLocked", "protectedAsk", "protectedAlways",
        "protectedSession", "protectedAlwaysOn", "protectedSessionOn", "protectedRevoke", "protectedRevokeSession",
        "protectedStopAlways", "protectedConfirm", "folderPassword", "bad_password", "too_many", "unlock_failed", "sync",
        "totp", "totp_required", "totp_setup_required", "bad_totp",
        "credentials", "locked", "disabled", "encryption", "continue", "recoveryCode",
        "useRecoveryCode", "useAuthenticatorCode", "showPassword", "hidePassword",
        "progress", "menuProgress", "updated", "syncing", "sending", "deleting", "renaming", "creatingFolder",
        "waiting", "syncError", "retrying", "syncDone", "trayIdle", "traySyncing", "trayError", "trayErrorDetail", "sendingCount",
        "syncErrors", "syncFailed", "pendingFiles", "fetchFailed", "tooLarge", "quota", "chunkUnsupported",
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
  const starting = new Set(runtime.starting());
  return { accounts: accounts.map((account) => publicAccount(account, running, starting)) };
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
      await refreshTray();
      notifyAccountsChanged();
      return startFailure(error);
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
    await refreshTray();
    return startFailure(error);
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
  await refreshTrayStatus();
  for (const target of BrowserWindow.getAllWindows()) {
    if (!target.isDestroyed()) target.webContents.send("locale:changed");
  }
  return localePayload();
});

ipcMain.handle("history:list", async (_event, accountId) => loadHistory(typeof accountId === "string" ? accountId : ""));

ipcMain.handle("history:open", async (_event, accountId) => {
  const id = String(accountId || "");
  if (!id) return { error: "not_found" };
  openAccountHistory(id);
  return { ok: true };
});

ipcMain.handle("progress:open", async () => {
  openProgress();
  return { ok: true };
});

ipcMain.handle("sync:status", async () => runtime.syncStatus());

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

const gotLock = app.requestSingleInstanceLock({
  appImage: launchedAppImage,
  mtime: launchedAppImageMtime,
});
if (!gotLock) {
  app.exit(0);
} else {
  app.on("second-instance", (_event, _argv, _cwd, data) => {
    const incoming = typeof data?.appImage === "string" ? data.appImage : "";
    const incomingMtime = Number(data?.mtime) || appImageMtime(incoming);
    const replaced = Boolean(
      incoming &&
        existsSync(incoming) &&
        incomingMtime > launchedAppImageMtime + 500,
    );
    if (replaced) {
      quitting = true;
      scheduleAppImageRelaunch(incoming);
      app.quit();
      return;
    }
    showWindow();
  });
}

async function startSavedAccounts() {
  const accounts = await loadAccounts();
  notifyAccountsChanged();
  await refreshTray();
  for (const account of accounts) {
    try {
      await runtime.start(account);
    } catch {
      /* a janela mostra o estado parado */
    }
    await refreshTray();
    notifyAccountsChanged();
  }
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  Menu.setApplicationMenu(null);
  locale = await loadLocale(app.getLocale());
  notifications = await loadNotifications();
  createTray();
  await createWindow();
  showWindow();
  await startSavedAccounts();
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
