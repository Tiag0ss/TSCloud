import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const source = path.dirname(require.resolve("swagger-ui-dist/package.json"));
const dest = path.resolve("public/swagger");
mkdirSync(dest, { recursive: true });
for (const file of [
  "swagger-ui.css",
  "swagger-ui-bundle.js",
  "swagger-ui-standalone-preset.js",
  "oauth2-redirect.html",
]) {
  cpSync(path.join(source, file), path.join(dest, file));
}
