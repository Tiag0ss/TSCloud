import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("tscloud", {
  list: () => ipcRenderer.invoke("accounts:list"),
  add: (payload) => ipcRenderer.invoke("accounts:add", payload),
  remove: (id) => ipcRenderer.invoke("accounts:remove", id),
  start: (id) => ipcRenderer.invoke("accounts:start", id),
  stop: (id) => ipcRenderer.invoke("accounts:stop", id),
  chooseFolder: () => ipcRenderer.invoke("dialog:folder"),
  openFolder: (folder) => ipcRenderer.invoke("folder:open", folder),
});
