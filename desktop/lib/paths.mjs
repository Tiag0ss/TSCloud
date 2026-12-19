import os from "node:os";
import path from "node:path";

export function configDir() {
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "TSCloud");
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "tscloud");
}

export function cacheRoot() {
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "TSCloud", "cache");
  }
  return path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache"), "tscloud");
}

export function folderName(name) {
  return String(name || "")
    .trim()
    .replace(/[<>:"/\\|?*]/g, "_");
}

export function defaultFolder(name) {
  const safe = folderName(name) || "conta";
  return path.join(os.homedir(), "TSCloud", safe);
}

export function underSkipped(rel, skipped) {
  return skipped.some((folder) => rel === folder || rel.startsWith(`${folder}/`));
}

export function normalizeRel(rel) {
  return String(rel || "")
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part && part !== "." && part !== "..")
    .join("/");
}
