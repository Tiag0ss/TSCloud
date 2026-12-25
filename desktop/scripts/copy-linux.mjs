import { copyFileSync, mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const built = path.join(root, "dist", "TSCloud-x86_64.AppImage");
const destDir = path.join(root, "..", "public", "downloads");
const dest = path.join(destDir, "TSCloud-x86_64.AppImage");
const tmp = `${dest}.new`;
mkdirSync(destDir, { recursive: true });
copyFileSync(built, tmp);
renameSync(tmp, dest);
