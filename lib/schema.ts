import { execute, query } from "./db";
import type { RowDataPacket } from "mysql2";
import { sha256Hex } from "./crypto";

let ready: Promise<void> | null = null;

export function migrate() {
  ready ??= runMigrate();
  return ready;
}

async function hasColumn(table: string, column: string) {
  const rows = await query<RowDataPacket[]>(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column],
  );
  return Boolean(rows[0]);
}

async function addColumn(table: string, column: string, ddl: string) {
  if (await hasColumn(table, column)) return;
  await execute(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

async function hashShareTokens() {
  const rows = await query<RowDataPacket[]>(
    `SELECT CHARACTER_MAXIMUM_LENGTH AS len FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'share_links' AND COLUMN_NAME = 'token'`,
  );
  if (Number(rows[0]?.len) < 64) {
    await execute("ALTER TABLE share_links MODIFY COLUMN token CHAR(64) NOT NULL");
  }
  const links = await query<RowDataPacket[]>("SELECT token FROM share_links");
  for (const row of links) {
    const token = String(row.token ?? "").trim();
    if (token.length !== 48) continue;
    await execute("UPDATE share_links SET token = ? WHERE token = ?", [sha256Hex(token), token]);
  }
}

async function widenSettingsValue() {
  const rows = await query<RowDataPacket[]>(
    `SELECT DATA_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'app_settings' AND COLUMN_NAME = 'value'`,
  );
  if (rows[0]?.DATA_TYPE === "varchar") {
    await execute("ALTER TABLE app_settings MODIFY COLUMN value TEXT NOT NULL");
  }
}

async function runMigrate() {
  await execute(`
    CREATE TABLE IF NOT EXISTS users (
      id CHAR(36) PRIMARY KEY,
      username VARCHAR(64) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at DATETIME NOT NULL
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS sessions (
      id CHAR(36) PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at DATETIME NOT NULL,
      INDEX (user_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS nodes (
      id CHAR(36) PRIMARY KEY,
      owner_id CHAR(36) NOT NULL,
      parent_id CHAR(36) NULL,
      kind ENUM('folder','file') NOT NULL,
      name_enc TEXT NOT NULL,
      name_hash CHAR(64) NOT NULL,
      mime VARCHAR(180) NOT NULL DEFAULT 'application/octet-stream',
      size BIGINT NOT NULL DEFAULT 0,
      version INT NOT NULL DEFAULT 1,
      content_sha CHAR(64) NULL,
      wrapped_key TEXT NULL,
      password_hash VARCHAR(255) NULL,
      updated_at DATETIME NOT NULL,
      UNIQUE KEY uniq_child (owner_id, parent_id, name_hash),
      INDEX (owner_id),
      INDEX (parent_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS folder_unlocks (
      session_id CHAR(36) NOT NULL,
      folder_id CHAR(36) NOT NULL,
      expires_at DATETIME NOT NULL,
      PRIMARY KEY (session_id, folder_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS device_unlocks (
      device_id CHAR(36) NOT NULL,
      folder_id CHAR(36) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      PRIMARY KEY (device_id, folder_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS share_links (
      token CHAR(64) PRIMARY KEY,
      node_id CHAR(36) NOT NULL,
      owner_id CHAR(36) NOT NULL,
      permission ENUM('read','edit') NOT NULL,
      password_hash VARCHAR(255) NULL,
      created_at DATETIME NOT NULL,
      INDEX (node_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS devices (
      id CHAR(36) PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      cursor_id BIGINT NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL,
      INDEX (user_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS changes (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      owner_id CHAR(36) NOT NULL,
      node_id CHAR(36) NOT NULL,
      action VARCHAR(16) NOT NULL,
      created_at DATETIME NOT NULL,
      INDEX (owner_id, id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS activity (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      owner_id CHAR(36) NOT NULL,
      node_id CHAR(36) NOT NULL,
      parent_id CHAR(36) NULL,
      kind ENUM('folder','file') NOT NULL,
      action VARCHAR(24) NOT NULL,
      name_enc TEXT NOT NULL,
      path_enc TEXT NOT NULL,
      created_at DATETIME NOT NULL,
      INDEX (owner_id, id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS file_versions (
      id CHAR(36) PRIMARY KEY,
      node_id CHAR(36) NOT NULL,
      owner_id CHAR(36) NOT NULL,
      version INT NOT NULL,
      mime VARCHAR(180) NOT NULL,
      size BIGINT NOT NULL,
      content_sha CHAR(64) NULL,
      wrapped_key TEXT NOT NULL,
      created_at DATETIME NOT NULL,
      INDEX (node_id, version),
      INDEX (owner_id)
    )
  `);
  await addColumn("users", "role", "role ENUM('user','admin') NOT NULL DEFAULT 'user'");
  await addColumn("users", "disabled", "disabled TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("users", "email", "email VARCHAR(255) NULL UNIQUE");
  await addColumn("nodes", "folder_color", "folder_color VARCHAR(16) NULL");
  await addColumn("nodes", "folder_icon", "folder_icon VARCHAR(32) NULL");
  await addColumn("nodes", "trashed_at", "trashed_at DATETIME NULL");
  await addColumn("nodes", "vault_salt", "vault_salt CHAR(32) NULL");
  await addColumn("nodes", "vault_verifier", "vault_verifier CHAR(64) NULL");
  await addColumn("nodes", "vault_check", "vault_check TEXT NULL");
  await addColumn("nodes", "content_sealed", "content_sealed TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("nodes", "name_sealed", "name_sealed TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("users", "quota_bytes", "quota_bytes BIGINT NULL");
  await addColumn("users", "last_seen_app_version", "last_seen_app_version VARCHAR(32) NULL");
  await addColumn("share_links", "expires_at", "expires_at DATETIME NULL");
  await addColumn("users", "totp_enabled", "totp_enabled TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("users", "totp_secret_enc", "totp_secret_enc TEXT NULL");
  await addColumn("users", "totp_pending_enc", "totp_pending_enc TEXT NULL");
  await addColumn("users", "totp_last_step", "totp_last_step BIGINT NULL");
  await addColumn("users", "failed_logins", "failed_logins INT NOT NULL DEFAULT 0");
  await addColumn("users", "locked_until", "locked_until DATETIME NULL");
  await addColumn("sessions", "created_at", "created_at DATETIME NULL");
  await addColumn("sessions", "user_agent", "user_agent VARCHAR(255) NULL");
  await addColumn("sessions", "ip", "ip VARCHAR(64) NULL");
  await addColumn("sessions", "last_seen_at", "last_seen_at DATETIME NULL");
  await addColumn("devices", "last_seen_at", "last_seen_at DATETIME NULL");
  await addColumn("devices", "ip", "ip VARCHAR(64) NULL");
  await addColumn("devices", "expires_at", "expires_at DATETIME NULL");
  await execute("UPDATE sessions SET created_at = COALESCE(created_at, DATE_SUB(expires_at, INTERVAL 30 DAY)) WHERE created_at IS NULL");
  await execute("UPDATE sessions SET last_seen_at = NOW() WHERE last_seen_at IS NULL");
  await execute("UPDATE devices SET expires_at = DATE_ADD(created_at, INTERVAL 90 DAY) WHERE expires_at IS NULL OR expires_at > DATE_ADD(created_at, INTERVAL 90 DAY)");
  await execute(`
    CREATE TABLE IF NOT EXISTS auth_attempts (
      attempt_key VARCHAR(255) PRIMARY KEY,
      hits INT NOT NULL,
      reset_at DATETIME NOT NULL
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS totp_recovery (
      id CHAR(36) PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      code_hash CHAR(64) NOT NULL UNIQUE,
      used_at DATETIME NULL,
      INDEX (user_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS login_challenges (
      token_hash CHAR(64) PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      kind ENUM('web','sync') NOT NULL,
      device_name VARCHAR(120) NULL,
      expires_at DATETIME NOT NULL,
      INDEX (user_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS favorites (
      user_id CHAR(36) NOT NULL,
      node_id CHAR(36) NOT NULL,
      created_at DATETIME NOT NULL,
      PRIMARY KEY (user_id, node_id),
      INDEX (node_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS node_grants (
      id CHAR(36) PRIMARY KEY,
      node_id CHAR(36) NOT NULL,
      owner_id CHAR(36) NOT NULL,
      grantee_id CHAR(36) NOT NULL,
      permission ENUM('read','edit') NOT NULL,
      created_at DATETIME NOT NULL,
      UNIQUE KEY uniq_grant (node_id, grantee_id),
      INDEX (grantee_id),
      INDEX (owner_id),
      INDEX (node_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS app_settings (
      name VARCHAR(64) PRIMARY KEY,
      value VARCHAR(255) NOT NULL
    )
  `);
  await widenSettingsValue();
  await hashShareTokens();
  await execute(`
    CREATE TABLE IF NOT EXISTS password_resets (
      id CHAR(36) PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      expires_at DATETIME NOT NULL,
      created_at DATETIME NOT NULL,
      INDEX (user_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS oauth_clients (
      id CHAR(36) PRIMARY KEY,
      user_id CHAR(36) NOT NULL,
      name VARCHAR(120) NOT NULL,
      secret_hash CHAR(64) NOT NULL,
      redirect_uris TEXT NOT NULL,
      created_at DATETIME NOT NULL,
      INDEX (user_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS oauth_codes (
      code_hash CHAR(64) PRIMARY KEY,
      client_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      redirect_uri VARCHAR(500) NOT NULL,
      scope VARCHAR(120) NOT NULL,
      code_challenge VARCHAR(128) NOT NULL,
      expires_at DATETIME NOT NULL,
      INDEX (client_id),
      INDEX (user_id)
    )
  `);
  await execute(`
    CREATE TABLE IF NOT EXISTS oauth_tokens (
      id CHAR(36) PRIMARY KEY,
      client_id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      access_hash CHAR(64) NOT NULL UNIQUE,
      refresh_hash CHAR(64) NOT NULL UNIQUE,
      scope VARCHAR(120) NOT NULL,
      expires_at DATETIME NOT NULL,
      refresh_expires_at DATETIME NOT NULL,
      INDEX (user_id),
      INDEX (client_id)
    )
  `);
  await execute(
    "INSERT IGNORE INTO app_settings (name, value) VALUES (?, ?)",
    ["history_content_days", "30"],
  );
  await execute(
    "INSERT IGNORE INTO app_settings (name, value) VALUES (?, ?)",
    ["share_link_days", "0"],
  );
  await execute(
    "INSERT IGNORE INTO app_settings (name, value) VALUES (?, ?)",
    ["allow_registration", "0"],
  );
  const admins = await query<RowDataPacket[]>("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (!admins[0]) {
    const first = await query<RowDataPacket[]>("SELECT id FROM users ORDER BY created_at ASC, username ASC LIMIT 1");
    if (first[0]) await execute("UPDATE users SET role = 'admin' WHERE id = ?", [first[0].id]);
  }
}
