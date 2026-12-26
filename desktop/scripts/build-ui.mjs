import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { THEME_EARLY_APPLY_SCRIPT } from "@tiag0ss/tsui";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const ui = path.join(root, "ui");
const tsui = path.join(root, "node_modules", "@tiag0ss/tsui", "dist");

mkdirSync(ui, { recursive: true });
cpSync(path.join(tsui, "styles.css"), path.join(ui, "tsui.css"));
cpSync(path.join(tsui, "fonts"), path.join(ui, "fonts"), { recursive: true });
writeFileSync(path.join(ui, "theme-early.js"), `${THEME_EARLY_APPLY_SCRIPT}\n`);

const shared = {
  absWorkingDir: root,
  bundle: true,
  format: "iife",
  jsx: "automatic",
  platform: "browser",
  target: "chrome128",
  sourcemap: false,
  logLevel: "info",
};

await build({
  ...shared,
  entryPoints: [path.join(ui, "src", "main.tsx")],
  outfile: path.join(ui, "app.js"),
});

await build({
  ...shared,
  entryPoints: [path.join(ui, "src", "protectedMain.tsx")],
  outfile: path.join(ui, "protected.js"),
});
