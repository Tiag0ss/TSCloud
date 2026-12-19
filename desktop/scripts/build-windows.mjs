import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const helper = path.join(root, "native", "tscloud-drive.exe");
const msi = path.join(root, "build", "winfsp.msi");

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: root });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(helper)) {
  console.error("Falta native/tscloud-drive.exe. Compile o helper Windows com o SDK WinFsp.");
  process.exit(1);
}

if (!existsSync(msi)) {
  console.error("Falta build/winfsp.msi. Descarregue o instalador WinFsp antes de gerar o setup.");
  process.exit(1);
}

run("npx", ["electron-builder", "--win", "nsis", "--x64", "--config", "electron-builder.win.json"]);

const built = path.join(root, "dist", "TSCloud-Setup.exe");
if (!existsSync(built)) {
  console.error("O instalador Windows não foi gerado.");
  process.exit(1);
}
mkdirSync(path.join(root, "..", "public", "downloads"), { recursive: true });
copyFileSync(built, path.join(root, "..", "public", "downloads", "TSCloud-Setup.exe"));
