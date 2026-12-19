import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, screen, shell, Tray } from "electron";
import { login } from "../lib/api.mjs";
import { loadAccounts, saveAccounts } from "../lib/config.mjs";
import { addHistory, loadHistory } from "../lib/history.mjs";
import { defaultFolder, folderName } from "../lib/paths.mjs";
import { createRuntime } from "../lib/runtime.mjs";
import { isLocale, LOCALE_LABELS, LOCALES, translate } from "../lib/messages.mjs";
import { loadLocale, loadNotifications, saveLocale, saveNotifications } from "../lib/settings.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
let windowRef = null;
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

async function recordSync(event) {
  try {
    const items = await addHistory(event);
    if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send("history:changed", items);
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

function showWindow() {
  if (!windowRef) return;
  windowRef.show();
  windowRef.focus();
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

function openAccountHistory(id) {
  showWindow();
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send("history:open", id);
}

function openOptions() {
  showWindow();
  if (windowRef && !windowRef.isDestroyed()) windowRef.webContents.send("options:open");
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
        "title", "add", "lead", "empty", "newAccount", "name", "server", "username", "password", "folder",
        "choose", "folderHint", "mode", "drive", "syncFolder", "cancel", "save", "folderMode", "driveMode",
        "active", "stopped", "start", "stop", "openFolder", "remove", "language", "menuAccount", "menuHistory", "menuOptions", "minimize", "maximize", "restore", "closeWindow",
        "history", "historyEmpty", "notifications", "syncDownload", "syncUpload", "syncDelete", "syncConflict", "quit", "loadFailed", "need_fields",
        "name_taken", "folder_taken", "login_failed", "not_found", "start_failed", "missing_helper", "mount_failed",
      ].map((key) => [key, translate(locale, key)]),
    ),
  };
}

async function createWindow() {
  windowRef = new BrowserWindow({
    width: 760,
    height: 720,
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
  const folder = path.resolve(String(payload?.folder || "").trim() || defaultFolder(name));
  const mode = payload?.mode === "folder" ? "folder" : "drive";
  if (!name || !validServer(server) || !username || !password) return { error: "need_fields" };
  try {
    const session = await login(server, username, password, name);
    const accounts = await loadAccounts();
    if (accounts.some((account) => (account.name || account.username) === name)) return { error: "name_taken" };
    if (accounts.some((account) => account.folder === folder)) return { error: "folder_taken" };
    const account = { id: randomUUID(), name, server, username, token: session.token, folder, mode };
    accounts.push(account);
    await saveAccounts(accounts);
    await runtime.start(account);
    await refreshTray();
    return { ok: true };
  } catch {
    return { error: "login_failed" };
  }
});

ipcMain.handle("accounts:remove", async (_event, id) => {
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

ipcMain.handle("folder:default", async (_event, name) => defaultFolder(String(name || "")));

ipcMain.handle("locale:get", async () => localePayload());

ipcMain.handle("locale:set", async (_event, next) => {
  if (!isLocale(next)) return localePayload();
  locale = next;
  await saveLocale(locale);
  await refreshTray();
  return localePayload();
});

ipcMain.handle("history:list", async (_event, accountId) => loadHistory(typeof accountId === "string" ? accountId : ""));

ipcMain.handle("notifications:set", async (_event, enabled) => {
  notifications = Boolean(enabled);
  await saveNotifications(notifications);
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
    windowRef.maximize();
    await new Promise((resolve) => setTimeout(resolve, 180));
    if ((await windowExpanded()) === expanded) windowRef.setFullScreen(!expanded);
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
});

app.on("activate", () => showWindow());

app.on("before-quit", (event) => {
  quitting = true;
  if (stopped) return;
  event.preventDefault();
  runtime.stopAll().finally(() => {
    stopped = true;
    app.quit();
  });
});
