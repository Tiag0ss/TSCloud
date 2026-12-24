> **This project is still in testing and may not be stable yet.** Expect incomplete behaviour, breaking changes, and data-loss risk. Do not use it as the only copy of important files. Keep backups of the database, the data folder, and the master key.

<p align="center">
  <img src="./docs/readme/logo.png" width="96" height="96" alt="TSCloud logo" />
</p>

<h1 align="center">TSCloud</h1>

<p align="center">
  Self-hosted cloud for storing, sharing, and editing files on hardware you control.
</p>

<p align="center">
  <img alt="Version 0.1.0" src="https://img.shields.io/badge/version-0.1.0-0d9488" />
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16-000000" />
  <img alt="React 19" src="https://img.shields.io/badge/react-19-61dafb" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-ready-3178c6" />
  <img alt="Docker" src="https://img.shields.io/badge/Docker-Compose-2496ed" />
</p>

<p align="center">
  <img src="./docs/readme/readme-drive.png" alt="TSCloud drive" width="100%" />
</p>

<p align="center">
  Encrypted at rest · MySQL catalogue · ONLYOFFICE · Desktop sync · OAuth2 API
</p>

---

## Quick start

You need Docker, Docker Compose, and Node.js to generate the environment file.

```bash
node scripts/prepare-env.mjs
docker compose up --build
```

`prepare-env.mjs` writes a `.env` file with generated database and ONLYOFFICE secrets. Do not share or commit that file. If `.env` already exists, the script leaves it unchanged.

Open [http://127.0.0.1:43127](http://127.0.0.1:43127) and create the first account. That account becomes the administrator.

The stack starts three services:

| Service | Role | Address |
| --- | --- | --- |
| `app` | TSCloud web app and API | [http://127.0.0.1:43127](http://127.0.0.1:43127) (or `APP_PORT`) |
| `mysql` | Catalogue database | internal |
| `onlyoffice` | Office document editor | [http://127.0.0.1:8088](http://127.0.0.1:8088) (or `ONLYOFFICE_PORT`) |

ONLYOFFICE can take a few minutes to become ready on first start. Until then, Office files can still be downloaded.

Health is exposed at [http://127.0.0.1:43127/health](http://127.0.0.1:43127/health).

## Gallery

<table>
  <tr>
    <td width="50%">
      <img src="./docs/readme/readme-login.png" alt="Sign in" />
      <p align="center"><strong>Sign in</strong><br />Username or email, four languages</p>
    </td>
    <td width="50%">
      <img src="./docs/readme/readme-shared.png" alt="Shared with me" />
      <p align="center"><strong>Sharing</strong><br />Shared folders and files, with owner</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/readme/readme-share.png" alt="Share dialog" />
      <p align="center"><strong>Links and grants</strong><br />Read or edit, password, expiry</p>
    </td>
    <td width="50%">
      <img src="./docs/readme/readme-sync.png" alt="Desktop sync downloads" />
      <p align="center"><strong>Desktop sync</strong><br />Linux AppImage and Windows installer</p>
    </td>
  </tr>
</table>

## Features

| | |
| --- | --- |
| **Drive** | Folder tree, search, favourites, sorting, folder colours and icons, drag and drop |
| **Files** | Preview, thumbnails, text editing, Office editing with ONLYOFFICE, zip download |
| **Access** | Account shares, public links, password-protected folders, recycle bin, quotas |
| **Accounts** | Username or email sign-in, password recovery by SMTP, administration area |
| **Clients** | Windows and Linux sync, virtual drive, several accounts at once |
| **API** | OAuth2 with PKCE, Swagger at `/docs`, file list, download, and upload |
| **i18n** | Portuguese, English, Spanish, and French |
| **Theme** | `system` / `light` / `dark`, palettes `synapse` · `catppuccin` · `ocean` · `forest` |

## Drive

MySQL holds the catalogue. File bytes live in a local folder and are encrypted with AES-256-GCM. File and folder names are encrypted in MySQL as well. The master key stays outside the data folder and outside the database.

Password-protected folders lock again after you leave them or after five minutes of inactivity. History keeps earlier versions; administration sets how long history content is kept. After that, the details remain and the file bytes are removed.

The first account created on a new install becomes the administrator. After that, an administrator creates further accounts, sets quotas, SMTP, history retention, and the default public-link expiry.

## Sharing

<p align="center">
  <img src="./docs/readme/readme-share.png" alt="TSCloud share dialog" width="100%" />
</p>

Share a file or folder with another account on the same server, with read or edit access. Public links can be read-only or editable, and may require a password or an expiry date.

Shared items appear under **Shared with me**. The listing shows the owner.

## Desktop sync

<p align="center">
  <img src="./docs/readme/readme-sync.png" alt="TSCloud desktop sync" width="100%" />
</p>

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

<p align="center">
  <img src="./docs/readme/readme-api.png" alt="TSCloud Swagger documentation" width="100%" />
</p>

Interactive documentation is at [http://127.0.0.1:43127/docs](http://127.0.0.1:43127/docs). Create an OAuth2 client from **Developers** in the account menu, at [http://127.0.0.1:43127/developers](http://127.0.0.1:43127/developers).

The public file API lives under `/api/v1` and expects a Bearer access token. Scopes are `files.read` and `files.write`. It can list, download, and upload files for the authorised account.

| Path | Purpose |
| --- | --- |
| `POST /api/oauth/token` | Exchange an authorization code or refresh token |
| `GET /api/v1/me` | Current account |
| `GET /api/v1/nodes` | List a folder |
| `GET /api/v1/files/{id}` | Download a file |
| `POST /api/v1/files` | Upload a file |

## Run without Docker

You need MySQL 8, Node.js 26, and ONLYOFFICE Document Server if you want to edit Office files in the browser.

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
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `APP_PORT` | Host port for the TSCloud web app (default `43127`) |
| `DATA_DIR` | Encrypted file store |
| `MASTER_KEY_PATH` | Master key file |
| `ONLYOFFICE_PORT` | Host port for ONLYOFFICE (default `8088`) |
| `ONLYOFFICE_URL` | Editor URL used by the browser |
| `ONLYOFFICE_INTERNAL_URL` | Editor URL used by the server |
| `ONLYOFFICE_JWT_SECRET` | Shared secret with ONLYOFFICE |
| `APP_INTERNAL_URL` | URL ONLYOFFICE uses to reach TSCloud |
| `TRUST_PROXY` | Set to `1` only when a reverse proxy you control sets `X-Forwarded-*`. Leave empty otherwise. |
| `TLS_CERT_PATH`, `TLS_KEY_PATH` | PEM certificate and key. When both are set, the app serves HTTPS on port `8443`. |
| `HTTPS_PORT` | Host port mapped to HTTPS (default `8443`) |
| `TLS_DIR` | Host folder mounted at `/certs` (default `./certs`) |

`DB_PASSWORD` and `ONLYOFFICE_JWT_SECRET` are required. Each upload is limited to 100 MiB.

If you change `APP_PORT`, also update `APP_INTERNAL_URL` so ONLYOFFICE can call back (for example `http://app:5000` in Docker, or `http://127.0.0.1:5000` on the host).

ONLYOFFICE can also be configured in **Administration → Settings → ONLYOFFICE** (public URL, internal URL, app callback URL, and JWT secret). Values saved there override the environment.

If ONLYOFFICE runs in Docker and the app runs on the host, set `APP_INTERNAL_URL=http://host.docker.internal:43127`.

HTTPS can terminate in two ways:

- Reverse proxy or Cloudflare in front of the app: leave `TLS_CERT_PATH` and `TLS_KEY_PATH` empty, set `TRUST_PROXY=1`, and keep the app on HTTP.
- Direct HTTPS on this server: put the certificate and key in `certs/`, set `TLS_CERT_PATH=/certs/cert.pem` and `TLS_KEY_PATH=/certs/key.pem`, then open `https://your-domain:8443` or map `HTTPS_PORT=443`. A Cloudflare Origin CA certificate works for traffic that comes through Cloudflare. A public certificate such as Let’s Encrypt is needed if browsers reach the server directly. Keep `APP_PORT` off the public internet in that mode. ONLYOFFICE still calls the app over HTTP on the internal port.

## Development

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js development server |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run build` | Production build |
| `npm run whats-new:generate` | Refresh `docs/whats-new/changelog.json` |
| `npm start` in `desktop/` | Run the desktop client without packaging |

## Release

A `V*` tag starts the Woodpecker pipeline. It lints and typechecks the app, builds the Linux AppImage and the Windows installer, then publishes `tiag0ss/tscloud`. The clients are copied into the image so the sync downloads stay available after deploy.

Release notes follow `package.json`, not the Git tag:

1. Bump `version` in `package.json`
2. Run `npm run whats-new:generate`
3. Curate `docs/whats-new/changelog.json`
4. Commit those files together
5. Create the `V*` tag

Details are in [`docs/whats-new/README.md`](docs/whats-new/README.md).

## Security

Encryption applies to the server disk. A synced folder on a computer stays in plaintext. Anyone who has the MySQL dump, the data folder, **and** the master key can decrypt ordinary files. Anyone missing the master key cannot recover them.

A password-protected folder adds a second layer. The browser or desktop client encrypts those files and the names inside the folder with a key derived from the folder password. The server stores only a verifier, never the password or the folder key. The master key alone cannot decrypt a protected folder or the names inside it. Without the folder password the files cannot be recovered, including by an administrator. Protected folders cannot be shared.

Browser sessions last at most 30 days and end after 1 hour without activity. Sync device tokens expire 90 days after they are issued and can be revoked from the profile. Public API CORS only reflects this origin or a registered OAuth redirect origin.

Keep `.env`, `data/`, and `keys/` out of git and out of image builds. Do not publish those files.

While an Office document is open, ONLYOFFICE keeps a temporary working copy. On save, TSCloud encrypts the file again.

## Backup

Copy these together:

- the MySQL database
- the data folder (`data/files` or the `cloud-data` volume)
- the master key (`keys/master.key` or the `cloud-keys` volume)

Without the master key, files cannot be recovered. A backup of only one of the three pieces is not enough.

## Limits of this version

This is a test release. There is no mobile app. Behaviour, storage format, and the public API may still change.
