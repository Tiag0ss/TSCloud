import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { detectLocale, isLocale } from "./messages.mjs";
import { configDir } from "./paths.mjs";

const file = () => path.join(configDir(), "settings.json");

async function readSettings() {
  try {
    const raw = JSON.parse(await readFile(file(), "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch (error) {
    if (error && error.code === "ENOENT") return {};
    throw error;
  }
}

async function writeSettings(settings) {
  await mkdir(configDir(), { recursive: true, mode: 0o700 });
  await chmod(configDir(), 0o700);
  await writeFile(file(), JSON.stringify(settings, null, 2), { mode: 0o600 });
  await chmod(file(), 0o600);
}

export async function loadLocale(fallback) {
  const settings = await readSettings();
  if (isLocale(settings.locale)) return settings.locale;
  return detectLocale(fallback);
}

export async function saveLocale(locale) {
  const settings = await readSettings();
  settings.locale = locale;
  await writeSettings(settings);
}

export async function loadNotifications() {
  const settings = await readSettings();
  return settings.notifications !== false;
}

export async function saveNotifications(enabled) {
  const settings = await readSettings();
  settings.notifications = Boolean(enabled);
  await writeSettings(settings);
}
