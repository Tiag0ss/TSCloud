const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("tscloud", {
  list: () => ipcRenderer.invoke("accounts:list"),
  add: (payload) => ipcRenderer.invoke("accounts:add", payload),
  update: (payload) => ipcRenderer.invoke("accounts:update", payload),
  remove: (id) => ipcRenderer.invoke("accounts:remove", id),
  start: (id) => ipcRenderer.invoke("accounts:start", id),
  stop: (id) => ipcRenderer.invoke("accounts:stop", id),
  openProtected: (id) => ipcRenderer.invoke("protected:open", id),
  protectedFolders: (id) => ipcRenderer.invoke("protected:list", id),
  grantProtected: (payload) => ipcRenderer.invoke("protected:grant", payload),
  dropProtected: (payload) => ipcRenderer.invoke("protected:drop", payload),
  onProtected: (callback) => {
    ipcRenderer.on("protected:changed", () => callback());
  },
  defaultFolder: (username) => ipcRenderer.invoke("folder:default", username),
  chooseFolder: () => ipcRenderer.invoke("dialog:folder"),
  openFolder: (folder) => ipcRenderer.invoke("folder:open", folder),
  locale: () => ipcRenderer.invoke("locale:get"),
  setLocale: (locale) => ipcRenderer.invoke("locale:set", locale),
  quit: () => ipcRenderer.invoke("app:quit"),
  minimize: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
  close: () => ipcRenderer.invoke("window:close"),
  maximized: () => ipcRenderer.invoke("window:maximized"),
  onMaximized: (callback) => {
    ipcRenderer.on("window:maximized", (_event, value) => callback(Boolean(value)));
  },
  history: (accountId) => ipcRenderer.invoke("history:list", accountId),
  openHistory: (accountId) => ipcRenderer.invoke("history:open", accountId),
  openProgress: () => ipcRenderer.invoke("progress:open"),
  syncStatus: () => ipcRenderer.invoke("sync:status"),
  onSyncStatus: (callback) => {
    ipcRenderer.on("sync:changed", (_event, status) => callback(status));
  },
  setNotifications: (enabled) => ipcRenderer.invoke("notifications:set", enabled),
  onHistory: (callback) => {
    ipcRenderer.on("history:changed", (_event, items) => callback(items));
  },
  onHistoryOpen: (callback) => {
    ipcRenderer.on("history:open", (_event, accountId) => callback(String(accountId || "")));
  },
  onOptionsOpen: (callback) => {
    ipcRenderer.on("options:open", () => callback());
  },
  onAccountsChanged: (callback) => {
    ipcRenderer.on("accounts:changed", () => callback());
  },
  onLocale: (callback) => {
    ipcRenderer.on("locale:changed", () => callback());
  },
  onNotifications: (callback) => {
    ipcRenderer.on("notifications:changed", (_event, enabled) => callback(Boolean(enabled)));
  },
});
