import { execute, query } from "./db";
import type { RowDataPacket } from "mysql2";

let ready: Promise<void> | null = null;

export function migrate() {
  ready ??= runMigrate();
  return ready;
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
    CREATE TABLE IF NOT EXISTS share_links (
      token CHAR(48) PRIMARY KEY,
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
  const rows = await query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM users");
  void rows;
}
