# TSCloud

Local cloud for hosting, sharing, and editing files. The database is MySQL. Files live in a local folder, encrypted with AES-256-GCM. Names are also encrypted in MySQL. The master key stays outside the data folder and outside the database.

The interface is available in Portuguese, English, Spanish, and French, with the same theme modes and palettes as Synapse.

## What it includes

- Local accounts with email, folders, and files
- Sign in with username or email, and recover a password by email when SMTP is configured
- Password-protected folders
- Link sharing, with read or edit access and an optional password
- Folder sharing with other accounts on this server, with read or edit access
- Administration area for accounts, storage, SMTP, and history retention
- Public API documented with Swagger, using OAuth2 to list, download, and upload files
- Text, Markdown, and CSV editing in the browser
- DOCX, XLSX, and PPTX editing with ONLYOFFICE
- Sync client for Windows and Linux

On the computer, the synced folder stays in plaintext. Encryption applies to the server disk.

The first account created on a new install is the administrator. After that, an administrator can create more accounts from the administration page.

## Run with Docker

```bash
node scripts/prepare-env.mjs
docker compose up --build
```

`prepare-env.mjs` creates a `.env` file with generated passwords. Do not share it or commit it to the repository.

Open `http://127.0.0.1:43127` and create the first account.

A `V*` tag starts the Woodpecker pipeline. It lints and typechecks the app, builds the Linux AppImage and the Windows installer, then publishes `tiag0ss/tscloud`. The clients are copied into the image so the sync downloads stay available after deploy.

Release notes follow `package.json`, not the Git tag. Bump the version, run `npm run whats-new:generate`, curate `docs/whats-new/changelog.json`, then commit those files together before creating the tag.

ONLYOFFICE is at `http://127.0.0.1:8088`. On first start the container may take a few minutes to become ready.

API documentation is at `http://127.0.0.1:43127/docs`. Create an OAuth2 client at `http://127.0.0.1:43127/developers`. The public file API lives under `/api/v1` and expects a Bearer access token.

## Run without Docker

You need MySQL 8, Node.js 22, and, to edit Office documents, an ONLYOFFICE Document Server.

```bash
node scripts/prepare-env.mjs
```

```sql
CREATE DATABASE tscloud CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'tscloud'@'localhost' IDENTIFIED BY 'the-password-from-the-env-file';
GRANT ALL PRIVILEGES ON tscloud.* TO 'tscloud'@'localhost';
```

In SQL, use the same `DB_PASSWORD` that was written to `.env`.

```bash
npm install
npm run dev -- -H 127.0.0.1 -p 43127
```

Next.js reads `.env`. Useful variables: `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DATA_DIR`, `MASTER_KEY_PATH`, `ONLYOFFICE_URL`, `ONLYOFFICE_JWT_SECRET`, `APP_INTERNAL_URL`. `DB_PASSWORD` and `ONLYOFFICE_JWT_SECRET` are required. Each upload is limited to 100 MiB.

If ONLYOFFICE runs in Docker and the app runs on the host, use `APP_INTERNAL_URL=http://host.docker.internal:43127`.

## Sync

The desktop client is an AppImage on Linux and an installer on Windows. It can keep several accounts, each in its own folder. The default mode mounts a virtual drive, similar to SeaDrive: files appear in the file manager and are downloaded when opened. A plain synced folder is also available. Password-protected folders stay out of sync until that account grants access. The password can be kept so the folder always syncs, or used only for the current session. Temporary access ends when the app restarts, and the tray can revoke it sooner.

Build the Linux AppImage on a Linux machine with libfuse development files:

```bash
cd desktop
npm install
npm run dist:linux
```

The AppImage is written to `desktop/dist/TSCloud-x86_64.AppImage`. For the Windows installer, place the WinFsp helper at `desktop/native/tscloud-drive.exe` and the WinFsp MSI at `desktop/build/winfsp.msi`, then run `npm run dist:win`. The Windows setup installs WinFsp when it is missing, so the virtual drive can mount. To try the client without packaging:

```bash
cd desktop
npm install
npm start
```

## Backup

Copy these together:

- the MySQL database
- the data folder (`data/files` or the `cloud-data` volume)
- the master key (`keys/master.key` or the `cloud-keys` volume)

Without the master key, files cannot be recovered. Anyone who has all three pieces can decrypt the content.

## Limits of this version

There is no trash, quota, mail, or mobile app. A folder password controls access in the app. While an Office document is open, ONLYOFFICE keeps a temporary copy; on save, the file is encrypted again.
