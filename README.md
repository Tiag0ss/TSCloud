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
  Encrypted at rest · Protected folders · MySQL catalogue · ONLYOFFICE · Desktop sync · OAuth2 API
</p>

---

## Contents

- [Quick start](#quick-start)
- [Gallery](#gallery)
- [Features](#features)
- [Comparison](#comparison)
- [Drive](#drive)
- [Protected folders](#protected-folders)
- [Sharing](#sharing)
- [Accounts and administration](#accounts-and-administration)
- [Profile](#profile)
- [Desktop sync](#desktop-sync)
- [API](#api)
- [Run without Docker](#run-without-docker)
- [HTTPS](#https)
- [Development](#development)
- [Docker image and deploy](#docker-image-and-deploy)
- [Release](#release)
- [Security](#security)
- [Backup](#backup)
- [Limits of this version](#limits-of-this-version)

## Quick start

You need Docker, Docker Compose, and Node.js to generate the environment file.

```bash
node scripts/prepare-env.mjs
docker compose up --build
```

`prepare-env.mjs` writes a `.env` file with generated database and ONLYOFFICE secrets. Do not share or commit that file. If `.env` already exists, the script leaves it unchanged.

Open [http://127.0.0.1:43127](http://127.0.0.1:43127). On a new install, the installer asks you to generate a master key or restore it from a backup. Save the master key when it is shown: it appears only once. Protecting the master key with a password is optional and is on by default. If you keep that option, unlock TSCloud from the console after each start:

```bash
docker compose exec -it app npm run unlock
```

If you turn protection off, the master key stays in plaintext on disk and TSCloud starts unlocked. Then create the first account. That account becomes the administrator.

Administrators must turn on two-factor authentication after the first sign-in. Save the recovery codes when they appear: they are shown only once, and they are required if the authenticator is lost. Until two-factor authentication is on, the drive stays closed.

Self-registration is closed after that first account. An administrator creates further accounts, or enables registration under **Administration → Settings → Access**.

The stack starts three services:

| Service | Role | Address |
| --- | --- | --- |
| `app` | TSCloud web app and API | [http://127.0.0.1:43127](http://127.0.0.1:43127) (or `APP_PORT`) |
| `mysql` | Catalogue database | internal |
| `onlyoffice` | Office document editor | [http://127.0.0.1:8088](http://127.0.0.1:8088) (or `ONLYOFFICE_PORT`) |

ONLYOFFICE can take a few minutes to become ready on first start. Until then, Office files can still be downloaded.

Health is exposed at [http://127.0.0.1:43127/health](http://127.0.0.1:43127/health). The response stays HTTP 200 while the app is locked or waiting for installation, and includes `locked` and `setupRequired`.

## Gallery

<table>
  <tr>
    <td width="50%">
      <img src="./docs/readme/readme-login.png" alt="Sign in" />
      <p align="center"><strong>Sign in</strong><br />Username or email. Create account appears when registration is open.</p>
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
| **Drive** | Folder tree, search, favourites, sorting, folder colours and icons, drag and drop, activity log, file history |
| **Files** | Preview, thumbnails, text editing, Office editing with ONLYOFFICE, zip download |
| **Protected folders** | Client-side encryption of file content and names, unlock that expires after inactivity, no sharing |
| **Access** | Account shares, public links with optional password and expiry, recycle bin, quotas |
| **Accounts** | Username or email sign-in, optional or required two-factor authentication, password recovery by SMTP |
| **Administration** | Accounts, quotas, SMTP, history retention, public-link defaults, registration, two-factor policy, ONLYOFFICE |
| **Clients** | Windows and Linux sync, virtual drive, several accounts at once, sync of protected folders after unlock |
| **API** | OAuth2 with PKCE, Swagger at `/docs`, file list, download, and upload of ordinary files |
| **i18n** | Portuguese, English, Spanish, and French |
| **Theme** | `system` / `light` / `dark`, palettes `synapse` · `catppuccin` · `ocean` · `forest` · `ledger` · `ember` |

## Comparison

Typical installs, as of December 2026. Nextcloud and Seafile are the default install, without optional encryption modules. OneDrive and Google Drive are consumer accounts. Optional extras can close some gaps; they are marked as optional.

### Features

| | TSCloud | Nextcloud | Seafile | OneDrive | Google Drive |
| --- | --- | --- | --- | --- | --- |
| Hosting | Self-hosted | Self-hosted | Self-hosted | Microsoft cloud | Google cloud |
| Web drive | Yes | Yes | Yes | Yes | Yes |
| Desktop sync | Windows and Linux | Windows, macOS, Linux | Windows, macOS, Linux | Windows and macOS | Windows and macOS |
| Virtual drive | Yes, default desktop mode | Virtual files on Windows and macOS; Linux in recent clients | SeaDrive | Files On-Demand | Drive for desktop |
| Mobile apps | No | Yes | Yes | Yes | Yes |
| Browser Office editing | ONLYOFFICE, included | Collabora or ONLYOFFICE, optional | ONLYOFFICE or Collabora, optional | Office on the web | Docs, Sheets, Slides |
| Preview, history, recycle bin | Yes | Yes | Yes | Yes | Yes |
| Account shares and public links | Yes; password and expiry on links | Yes | Yes | Yes | Yes |
| Quotas | Yes | Yes | Yes | Plan storage | Plan storage |
| Public file API | OAuth2 with PKCE | WebDAV and OCS | REST API | Microsoft Graph | Drive API |
| Calendar, contacts, chat | No | Apps | Wiki, with SeaDoc; no calendar or chat | Linked Microsoft apps | Linked Google apps |

### Security

| | TSCloud | Nextcloud | Seafile | OneDrive | Google Drive |
| --- | --- | --- | --- | --- | --- |
| Files encrypted at rest by default | Yes, AES-256-GCM | No; server-side encryption is optional | No, for ordinary libraries | Yes, Microsoft-held keys | Yes, Google-held keys |
| File and folder names encrypted by default | Yes | No | No | Provider can read names | Provider can read names |
| Master key on disk | Optional wrap with scrypt and AES-256-GCM; unlock from the console. Without wrap, the key stays in plaintext | Instance secret in `config.php` | Server can read ordinary libraries | Azure Key Vault, Microsoft-managed | Google KMS |
| Area the server operator cannot open | Protected folders: client-side AES-GCM, names included | End-to-end encryption, optional | Encrypted libraries, optional; names stay visible | Personal Vault is a second sign-in, not end-to-end encryption | Client-side encryption is Workspace only |
| Who can read ordinary files | The server, after unlock when the master key is wrapped | The server administrator | The server administrator | Microsoft | Google |
| Two-factor authentication | TOTP; required for administrators | Available; administrator policy | Available | Microsoft account, passkeys | Google account, passkeys |
| HTTPS | Set by the operator | Set by the operator | Set by the operator | Always | Always |
| Synced files on the computer | Plaintext | Plaintext | Plaintext, unless the library is encrypted | Plaintext, Personal Vault can use BitLocker | Plaintext |

TSCloud encrypts ordinary files for the server disk. When the master key is wrapped, the server reads those files after unlock. When it is not wrapped, the server can read them whenever it has the key file. An administrator and ONLYOFFICE can read ordinary files while the app is running. Protected folders are the layer the server cannot open. Details are in [Security](#security) and [Protected folders](#protected-folders).

## Drive

MySQL holds the catalogue. Ordinary file bytes live in a local folder and are encrypted with AES-256-GCM. File and folder names are encrypted in MySQL as well. The master key stays outside the data folder and outside the database.

History keeps earlier versions. Administration sets how long history content is kept. After that, the details remain and the file bytes are removed.

Each upload is limited to 4 GiB by default. Set `MAX_UPLOAD_BYTES` to change that limit.

## Protected folders

A password-protected folder is encrypted in the browser or the desktop client. The key is derived from the folder password and is never stored on the server. File content and the names inside the folder use that key. The server keeps only a salt, a verifier, and a check blob. The master key alone cannot decrypt those files or those names. The folder’s own name stays visible outside the folder.

The folder locks again after you leave it or after five minutes of inactivity. While it is locked, the names and contents inside stay hidden. Protected folders, and anything inside them or that contains them, cannot be shared. Office files inside a protected folder cannot be opened in ONLYOFFICE; download them instead. Files inside a protected folder are downloaded one by one, not as a zip. Files cannot be moved across the protected-folder boundary.

Change the folder password, or remove protection, only while you still know the current password. If the password is forgotten, the files cannot be recovered, including by an administrator. Administration can list which accounts have protected folders; it cannot open or reset them.

## Sharing

<p align="center">
  <img src="./docs/readme/readme-share.png" alt="TSCloud share dialog" width="100%" />
</p>

Share an ordinary file or folder with another account on the same server, with read or edit access. Public links can be read-only or editable, and may require a password or an expiry date. Administration sets the default public-link lifetime.

Shared items appear under **Shared with me**. The listing shows the owner.

Protected folders cannot be shared, by link or with another account.

## Accounts and administration

The first account on a new install is the administrator. After that, registration stays closed until an administrator turns it on.

**Administration** has three areas:

| Area | Purpose |
| --- | --- |
| **Overview** | Accounts, storage, sessions, devices, shares, and recent activity |
| **Users** | Create accounts, set quotas, reset passwords, disable accounts, reset two-factor authentication, list protected folders |
| **Settings** | History retention, SMTP, public-link defaults, ONLYOFFICE, and access |

**Settings → Access** controls self-registration and whether ordinary users must turn on two-factor authentication. Administrators always need two-factor authentication. When the user policy is on, other accounts must turn it on after signing in and cannot use the drive until they do. An administrator can reset another account’s two-factor authentication; that account then has to set it up again.

Password recovery by email works when SMTP is configured and the account has an email address. Failed sign-in attempts and new sync devices can send an email alert to that address. Ten failed sign-ins lock the account for 15 minutes.

ONLYOFFICE can also be configured in **Administration → Settings → ONLYOFFICE** (public URL, internal URL, app callback URL, and JWT secret). Values saved there override the environment.

## Profile

**My profile** has an account tab and a security tab. Security is split into **Password**, **Two-factor**, and **Sessions**.

On **Two-factor**, an account can turn authentication on, copy or regenerate recovery codes, and turn it off when policy allows it. Regenerating codes asks for the account password and a current authenticator or recovery code. Administrators cannot turn two-factor authentication off.

On **Sessions**, the account can revoke browser sessions and sync-device tokens. Browser sessions last at most 30 days and end after 1 hour without activity. Sync-device tokens expire 90 days after they are issued.

## Desktop sync

<p align="center">
  <img src="./docs/readme/readme-sync.png" alt="TSCloud desktop sync" width="100%" />
</p>

The desktop client ships as a Linux AppImage and a Windows installer. Signed-in users can download the builds from **Sync apps** when those files are present on the server.

Each account can use its own local folder. The default mode mounts a virtual drive, similar to SeaDrive: files appear in the file manager and are downloaded when opened. A plain synced folder is also available. The client can keep several accounts at once.

Password-protected folders sync after that account grants access. The password can be remembered so the folder always syncs, or used only for the current session. Temporary access ends when the app restarts, and the tray can revoke it sooner. The client derives the same folder key as the browser, so sealed names and file content stay encrypted until that unlock.

If two-factor authentication is required and not yet set up, the client cannot sign in until the account finishes that step in the browser.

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

Interactive documentation is at [http://127.0.0.1:43127/docs](http://127.0.0.1:43127/docs). Administrators create an OAuth2 client from **Developers** in Administration, at [http://127.0.0.1:43127/developers](http://127.0.0.1:43127/developers).

The public file API lives under `/api/v1` and expects a Bearer access token. Scopes are `files.read` and `files.write`. It can list, download, and upload ordinary files for the authorised account. Files inside a protected folder are encrypted on the client, so the public API cannot decrypt them and returns `vault_required`.

CORS for the OAuth and public API does not use `*`. It reflects the request origin only when that origin is this host or a registered OAuth redirect origin.

| Path | Purpose |
| --- | --- |
| `POST /api/oauth/token` | Exchange an authorization code or refresh token |
| `GET /api/v1/me` | Current account |
| `GET /api/v1/nodes` | List a folder |
| `GET /api/v1/nodes/{id}` | Read node metadata |
| `GET /api/v1/files/{id}` | Download a file |
| `POST /api/v1/files` | Upload a file |

If two-factor authentication is required and not yet set up, API calls for that account are refused until setup is finished.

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

On a new install, complete the installer in the browser. If you protected the master key, unlock from another terminal:

```bash
npm run unlock
```

On Windows the same command talks to the local named pipe. Do not put the unlock password in `.env`. If protection was left off, skip this step.

Next.js reads `.env`. Useful variables:

| Variable | Purpose |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `APP_PORT` | Host port for the TSCloud web app (default `43127`) |
| `DATA_DIR` | Encrypted file store |
| `MASTER_KEY_PATH` | Master key file. The installer can wrap it or store a plaintext hexadecimal key. Existing plaintext keys keep working. |
| `ONLYOFFICE_PORT` | Host port for ONLYOFFICE (default `8088`) |
| `ONLYOFFICE_URL` | Editor URL used by the browser |
| `ONLYOFFICE_INTERNAL_URL` | Editor URL used by the server |
| `ONLYOFFICE_JWT_SECRET` | Shared secret with ONLYOFFICE |
| `APP_INTERNAL_URL` | URL ONLYOFFICE uses to reach TSCloud |
| `TRUST_PROXY` | Set to `1` only when a reverse proxy you control sets `X-Forwarded-*`. Leave empty otherwise. |
| `TLS_CERT_PATH`, `TLS_KEY_PATH` | PEM certificate and key. When both are set, the app serves HTTPS on port `8443`. |
| `HTTPS_PORT` | Host port mapped to HTTPS (default `8443`) |
| `TLS_DIR` | Host folder mounted at `/certs` (default `./certs`) |
| `MAX_UPLOAD_BYTES` | Maximum upload size in bytes (default 4 GiB) |

`DB_PASSWORD` and `ONLYOFFICE_JWT_SECRET` are required. Each upload is limited to 4 GiB unless `MAX_UPLOAD_BYTES` is set.

If you change `APP_PORT`, also update `APP_INTERNAL_URL` so ONLYOFFICE can call back (for example `http://app:5000` in Docker, or `http://127.0.0.1:5000` on the host).

If ONLYOFFICE runs in Docker and the app runs on the host, set `APP_INTERNAL_URL=http://host.docker.internal:43127`.

## HTTPS

HTTPS can terminate in two ways:

- Reverse proxy or Cloudflare in front of the app: leave `TLS_CERT_PATH` and `TLS_KEY_PATH` empty, set `TRUST_PROXY=1`, and keep the app on HTTP.
- Direct HTTPS on this server: put the certificate and key in `certs/`, set `TLS_CERT_PATH=/certs/cert.pem` and `TLS_KEY_PATH=/certs/key.pem`, then open `https://your-domain:8443` or map `HTTPS_PORT=443`. A Cloudflare Origin CA certificate works for traffic that comes through Cloudflare. A public certificate such as Let’s Encrypt is needed if browsers reach the server directly. Keep `APP_PORT` off the public internet in that mode. ONLYOFFICE still calls the app over HTTP on the internal port.

## Development

| Script | Purpose |
| --- | --- |
| `npm run dev` | Next.js development server |
| `npm run unlock` | Unlock a wrapped master key from the console |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript |
| `npm run build` | Production build |
| `npm run whats-new:generate` | Refresh `docs/whats-new/changelog.json` |
| `npm start` in `desktop/` | Run the desktop client without packaging |

## Docker image and deploy

`./docker-build.sh` reads `version` from `package.json`, builds the image, and always tags both `tiag0ss/tscloud:<version>` and `tiag0ss/tscloud:latest`. It then pushes those two tags. Set `SKIP_PUSH=1` to keep the tags local.

```bash
./docker-build.sh
```

`./deploy.sh` starts the Compose stack from `tiag0ss/tscloud:latest` and waits for `/health`. Use `BUILD=1` to build first, or `PULL=1` to pull the version and `latest` tags from Docker Hub.

```bash
BUILD=1 ./deploy.sh
PULL=1 ./deploy.sh
```

Set `DOCKER_USERNAME` if the image should live under another Docker Hub account. Override `TSCLOUD_TAG` to run the version tag instead of `latest`. `docker compose up --build` still builds from the local Dockerfile.

## Release

A `V*` tag starts the Woodpecker pipeline. It lints and typechecks the app, builds the Linux AppImage and the Windows installer, then publishes `tiag0ss/tscloud` with the same `latest` and version tags. The clients are copied into the image so the sync downloads stay available after deploy.

Release notes follow `package.json`, not the Git tag:

1. Bump `version` in `package.json`
2. Run `npm run whats-new:generate`
3. Curate `docs/whats-new/changelog.json`
4. Commit those files together
5. Create the `V*` tag

Details are in [`docs/whats-new/README.md`](docs/whats-new/README.md).

## Security

Encryption of ordinary files applies to the server disk. A synced folder on a computer stays in plaintext. Anyone who has the MySQL dump, the data folder, **and** the master key can decrypt ordinary files. Anyone missing the master key cannot recover them.

The installer can wrap the master key with a password, or leave it in plaintext. Wrapping is on by default. When the key is wrapped, the unlock password is never stored, and after each start the browser only shows that TSCloud is locked until `npm run unlock` succeeds. When protection is off, `master.key` is a 64-character hexadecimal value and TSCloud starts unlocked. Older installs that already use that hexadecimal format continue to start unlocked.

Protected folders add a second layer that depends on the folder password. Without that password, those files and the names inside the folder cannot be recovered. A backup of the server does not include forgotten folder passwords.

Keep `.env`, `data/`, `keys/`, and `certs/` out of git and out of image builds. Do not publish those files.

While an Office document is open, ONLYOFFICE keeps a temporary working copy. On save, TSCloud encrypts the file again. Office editing is unavailable inside protected folders.

Sign-in payloads are encrypted in transit at the application layer. Browser cookies, CSRF checks, account lockout, and security headers apply to the web app. Script CSP uses a per-request nonce. Sessions, device tokens, and the public-API CORS rules are described in [Profile](#profile) and [API](#api).

A comparison with Nextcloud, Seafile, OneDrive, and Google Drive is in [Comparison](#comparison).

## Backup

Copy these together:

- the MySQL database
- the data folder (`data/files` or the `cloud-data` volume)
- the master key (`keys/master.key` or the `cloud-keys` volume)
- the unlock password, stored separately from the server, when the master key is wrapped

Without the master key, files cannot be recovered. A wrapped key also needs the unlock password after each start. Keep the hexadecimal backup shown by the installer as well: it is the master key itself. A backup of only one of these pieces is not enough.

Protected-folder passwords are not stored on the server. Keep those passwords separately. Without them, the files inside those folders cannot be restored from the backup.

## Limits of this version

This is a test release. There is no mobile app. The public API cannot read or write files inside protected folders. Behaviour, storage format, and the public API may still change.
