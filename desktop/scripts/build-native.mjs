import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "native", process.platform === "win32" ? "tscloud-drive.exe" : "tscloud-drive");
mkdirSync(path.join(root, "native"), { recursive: true });

if (process.platform === "win32") {
  const result = spawnSync("gcc", ["-O2", "-o", out, path.join(root, "native", "drive.c"), "-lfuse", "-lws2_32"], { stdio: "inherit" });
  process.exit(result.status ?? 1);
}

const flags = spawnSync("pkg-config", ["--cflags", "--libs", "fuse"], { encoding: "utf8" });
if (flags.status !== 0) {
  console.error("libfuse de desenvolvimento em falta.");
  process.exit(1);
}
const probe = spawnSync("gcc", ["-print-libgcc-file-name"], { encoding: "utf8" });
const gccDir = probe.status === 0 ? path.dirname(probe.stdout.trim()) : "";
const result = spawnSync(
  "gcc",
  [...(gccDir ? [`-B${gccDir}/`] : []), "-O2", "-o", out, path.join(root, "native", "drive.c"), ...flags.stdout.trim().split(/\s+/), "-pthread"],
  { stdio: "inherit" },
);
process.exit(result.status ?? 1);
