import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env")) {
  console.log(".env already exists");
  process.exit(0);
}

const secret = () => randomBytes(24).toString("base64url");
const lines = [
  `DB_PASSWORD=${secret()}`,
  `DB_ROOT_PASSWORD=${secret()}`,
  `ONLYOFFICE_JWT_SECRET=${secret()}`,
  "DB_HOST=127.0.0.1",
  "DB_USER=tscloud",
  "DB_NAME=tscloud",
  "",
];
writeFileSync(".env", lines.join("\n"), { mode: 0o600 });
console.log("Wrote .env");
