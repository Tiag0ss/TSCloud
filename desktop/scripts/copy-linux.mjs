import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const built = path.join(root, "dist", "TSCloud-x86_64.AppImage");
mkdirSync(path.join(root, "..", "public", "downloads"), { recursive: true });
copyFileSync(built, path.join(root, "..", "public", "downloads", "TSCloud-x86_64.AppImage"));
