# TSCloud

> **This project is still in testing and may not be stable yet.** Expect incomplete behaviour, breaking changes, and data-loss risk. Do not use it as the only copy of important files. Keep backups of the database, the data folder, and the master key.

TSCloud is a self-hosted cloud for storing, sharing, and editing files. It is meant to run on hardware you control. MySQL holds the catalogue. File bytes live in a local folder and are encrypted with AES-256-GCM. File and folder names are encrypted in MySQL as well. The master key stays outside the data folder and outside the database.

The web interface is available in Portuguese, English, Spanish, and French, with light, dark, and system themes plus colour palettes.

## Features

- Local accounts with username, email, and password
- Sign-in with username or email, password change, and password recovery by email when SMTP is configured
- Drive with a folder tree, search across the account, favourites, sorting, and folder colours and icons
- Drag and drop of files from the computer, and of files and folders already in the drive
- File preview, image thumbnails, and type icons
- In-browser editing for text, Markdown, CSV, and JSON
- DOCX, XLSX, and PPTX editing with ONLYOFFICE
- File history with restore; administration sets how long history content is kept
- Recycle bin with restore, permanent delete, and empty-bin
- Password-protected folders that lock again after leaving the folder or after inactivity
- Public share links with read or edit access, an optional password, and optional expiry
- Sharing with other accounts on the same server, with read or edit access
- Per-account storage quotas
- Activity log for the signed-in account
- Administration for accounts, storage, SMTP, history retention, and default public-link expiry
- What’s New notes after an update, and a full changelog from the account menu
- Public OAuth2 API with Swagger documentation
- Desktop sync client for Windows and Linux, including a virtual drive

The first account created on a new install becomes the administrator. After that, an administrator creates further accounts from the administration area.

## Security notes

Encryption applies to the server disk. A synced folder on a computer stays in plaintext. Anyone who has the MySQL dump, the data folder, **and** the master key can decrypt the files. Anyone missing the master key cannot recover them.

Keep `.env`, `data/`, and `keys/` out of git and out of image builds. Do not publish those files.

While an Office document is open, ONLYOFFICE keeps a temporary working copy. On save, TSCloud encrypts the file again.

## Run with Docker

You need Docker, Docker Compose, and Node.js to generate the environment file.

```bash
node scripts/prepare-env.mjs
docker compose up --build
```

`prepare-env.mjs` writes a `.env` file with generated database and ONLYOFFICE secrets. Do not share or commit that file. If `.env` already exists, the script leaves it unchanged.

Open [http://127.0.0.1:43127](http://127.0.0.1:43127) and create the first account.

The stack starts three services:

| Service | Role | Address |
|---------|------|---------|
| `app` | TSCloud web app and API | [http://127.0.0.1:43127](http://127.0.0.1:43127) |
| `mysql` | Catalogue database | internal |
| `onlyoffice` | Office document editor | [http://127.0.0.1:8088](http://127.0.0.1:8088) |

ONLYOFFICE can take a few minutes to become ready on first start. Until then, Office files can still be downloaded.

Health is exposed at [http://127.0.0.1:43127/health](http://127.0.0.1:43127/health).

## Run without Docker

You need MySQL 8, Node.js 22, and ONLYOFFICE Document Server if you want to edit Office files in the browser.

```bash
node scripts/prepare-env.mjs
```

```sql
CREATE DATABASE tscloud CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'tscloud'@'localhost' IDENTIFIED BY 'the-password-from-the-env-file';
GRANT ALL PRIVILEGES ON tscloud.* TO 'tscloud'@'localhost';
```

Use the same `DB_PASSWORD` that was written to `.env`.

```bash
npm install
npm run dev -- -H 127.0.0.1 -p 43127
```

Next.js reads `.env`. Useful variables:

| Variable | Purpose |
|----------|---------|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `DATA_DIR` | Encrypted file store |
| `MASTER_KEY_PATH` | Master key file |
| `ONLYOFFICE_URL` | Editor URL used by the browser |
| `ONLYOFFICE_INTERNAL_URL` | Editor URL used by the server |
| `ONLYOFFICE_JWT_SECRET` | Shared secret with ONLYOFFICE |
| `APP_INTERNAL_URL` | URL ONLYOFFICE uses to reach TSCloud |

`DB_PASSWORD` and `ONLYOFFICE_JWT_SECRET` are required. Each upload is limited to 100 MiB.

If ONLYOFFICE runs in Docker and the app runs on the host, set `APP_INTERNAL_URL=http://host.docker.internal:43127`.

## Sync clients

The desktop client ships as a Linux AppImage and a Windows installer. Signed-in users can download the builds from **Sync apps** when those files are present on the server.

Each account can use its own local folder. The default mode mounts a virtual drive, similar to SeaDrive: files appear in the file manager and are downloaded when opened. A plain synced folder is also available. The client can keep several accounts at once.

Password-protected folders stay out of sync until that account grants access. The password can be remembered so the folder always syncs, or used only for the current session. Temporary access ends when the app restarts, and the tray can revoke it sooner.

On the computer, synced files are stored in plaintext.

### Build the clients

Linux AppImage, on a Linux machine with libfuse development files:

```bash
cd desktop
npm install
npm run dist:linux
```

The AppImage is written to `desktop/dist/TSCloud-x86_64.AppImage` and copied to `public/downloads/`.

Windows installer: place the WinFsp helper at `desktop/native/tscloud-drive.exe` and the WinFsp MSI at `desktop/build/winfsp.msi`, then:

```bash
cd desktop
npm install
npm run dist:win
```

The setup is written to `desktop/dist/TSCloud-Setup.exe` and copied to `public/downloads/`. The Windows installer installs WinFsp when it is missing, so the virtual drive can mount.

To try the client without packaging:

```bash
cd desktop
npm install
npm start
```

## API

Interactive documentation is at [http://127.0.0.1:43127/docs](http://127.0.0.1:43127/docs). Create an OAuth2 client from **Developers** in the account menu, at [http://127.0.0.1:43127/developers](http://127.0.0.1:43127/developers).

The public file API lives under `/api/v1` and expects a Bearer access token. It can list, download, and upload files for the authorised account.

## Release

A `V*` tag starts the Woodpecker pipeline. It lints and typechecks the app, builds the Linux AppImage and the Windows installer, then publishes `tiag0ss/tscloud`. The clients are copied into the image so the sync downloads stay available after deploy.

Release notes follow `package.json`, not the Git tag:

1. Bump `version` in `package.json`
2. Run `npm run whats-new:generate`
3. Curate `docs/whats-new/changelog.json`
4. Commit those files together
5. Create the `V*` tag

Details are in [`docs/whats-new/README.md`](docs/whats-new/README.md).

## Backup

Copy these together:

- the MySQL database
- the data folder (`data/files` or the `cloud-data` volume)
- the master key (`keys/master.key` or the `cloud-keys` volume)

Without the master key, files cannot be recovered. A backup of only one of the three pieces is not enough.

## Limits of this version

This is a test release. There is no mobile app. Folder passwords control access in the app and in the desktop client; they are not a substitute for the server-side encryption. Behaviour, storage format, and the public API may still change.
