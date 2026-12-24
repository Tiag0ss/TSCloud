import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

if (existsSync(".env")) {
  console.log(".env already exists");
  process.exit(0);
}

const secret = () => randomBytes(24).toString("base64url");
const appPort = "43127";
const onlyOfficePort = "8088";
const lines = [
  `DB_PASSWORD=${secret()}`,
  `DB_ROOT_PASSWORD=${secret()}`,
  `ONLYOFFICE_JWT_SECRET=${secret()}`,
  "DB_HOST=127.0.0.1",
  "DB_USER=tscloud",
  "DB_NAME=tscloud",
  `APP_PORT=${appPort}`,
  `ONLYOFFICE_PORT=${onlyOfficePort}`,
  `ONLYOFFICE_URL=http://127.0.0.1:${onlyOfficePort}`,
  "ONLYOFFICE_INTERNAL_URL=http://onlyoffice",
  `APP_INTERNAL_URL=http://app:${appPort}`,
  "TRUST_PROXY=",
  "TLS_CERT_PATH=",
  "TLS_KEY_PATH=",
  "HTTPS_PORT=8443",
  "",
];
writeFileSync(".env", lines.join("\n"), { mode: 0o600 });
console.log("Wrote .env");
