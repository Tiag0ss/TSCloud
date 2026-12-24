import type { RowDataPacket } from "mysql2";
import { SESSION_IDLE_MINUTES } from "./config";
import { nameHash } from "./crypto";
import { query } from "./db";
import { migrate } from "./schema";
import { historyContentDays } from "./settings";
import { smtpConfig } from "./smtp";

export type AdminOverviewUser = {
  username: string;
  bytes: number;
  files: number;
};

export type AdminOverviewRecent = {
  username: string;
  role: "user" | "admin";
  createdAt: string;
};

function count(row: RowDataPacket | undefined, key: string) {
  return Number(row?.[key] ?? 0);
}

export async function adminOverview() {
  await migrate();
  const days = await historyContentDays();
  const rootHash = await nameHash(null, "");
  const [users, storage, folders, history, sharing, sessions, activity, topUsers, recentUsers, smtp] = await Promise.all([
    query<RowDataPacket[]>(
      `SELECT COUNT(*) AS users,
              SUM(disabled = 1) AS disabled,
              SUM(role = 'admin') AS admins,
              SUM(disabled = 0) AS active,
              SUM(email IS NULL OR email = '') AS missingEmail
       FROM users`,
    ),
    query<RowDataPacket[]>(
      "SELECT COALESCE(SUM(CASE WHEN kind = 'file' THEN size ELSE 0 END), 0) AS bytes, SUM(kind = 'file') AS files FROM nodes",
    ),
    query<RowDataPacket[]>(
      "SELECT COUNT(*) AS folders FROM nodes WHERE kind = 'folder' AND NOT (parent_id IS NULL AND name_hash = ?)",
      [rootHash],
    ),
    query<RowDataPacket[]>(
      `SELECT COUNT(*) AS versions,
              SUM(wrapped_key <> '' AND created_at > DATE_SUB(NOW(), INTERVAL ? DAY)) AS available,
              COALESCE(SUM(CASE WHEN wrapped_key <> '' AND created_at > DATE_SUB(NOW(), INTERVAL ? DAY) THEN size ELSE 0 END), 0) AS bytes
       FROM file_versions`,
      [days, days],
    ),
    query<RowDataPacket[]>(
      `SELECT
         (SELECT COUNT(*) FROM node_grants) AS grants,
         (SELECT COUNT(*) FROM share_links) AS links`,
    ),
    query<RowDataPacket[]>(
      `SELECT
         (SELECT COUNT(*) FROM sessions WHERE expires_at > NOW() AND last_seen_at IS NOT NULL AND last_seen_at > DATE_SUB(NOW(), INTERVAL ? MINUTE)) AS sessions,
         (SELECT COUNT(*) FROM devices) AS devices`,
      [SESSION_IDLE_MINUTES],
    ),
    query<RowDataPacket[]>(
      "SELECT COUNT(*) AS activityDay FROM activity WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)",
    ),
    query<RowDataPacket[]>(
      `SELECT u.username,
              COALESCE(SUM(CASE WHEN n.kind = 'file' THEN n.size ELSE 0 END), 0) AS bytes,
              COALESCE(SUM(CASE WHEN n.kind = 'file' THEN 1 ELSE 0 END), 0) AS files
       FROM users u
       LEFT JOIN nodes n ON n.owner_id = u.id
       GROUP BY u.id, u.username
       ORDER BY bytes DESC, u.username ASC
       LIMIT 5`,
    ),
    query<RowDataPacket[]>("SELECT username, role, created_at FROM users ORDER BY created_at DESC, username ASC LIMIT 5"),
    smtpConfig(),
  ]);

  return {
    users: count(users[0], "users"),
    disabled: count(users[0], "disabled"),
    admins: count(users[0], "admins"),
    active: count(users[0], "active"),
    missingEmail: count(users[0], "missingEmail"),
    bytes: count(storage[0], "bytes"),
    files: count(storage[0], "files"),
    folders: count(folders[0], "folders"),
    historyBytes: count(history[0], "bytes"),
    historyVersions: count(history[0], "versions"),
    historyAvailable: count(history[0], "available"),
    grants: count(sharing[0], "grants"),
    shareLinks: count(sharing[0], "links"),
    sessions: count(sessions[0], "sessions"),
    devices: count(sessions[0], "devices"),
    activityDay: count(activity[0], "activityDay"),
    historyContentDays: days,
    smtpReady: Boolean(smtp),
    topUsers: topUsers.map((row) => ({
      username: row.username as string,
      bytes: Number(row.bytes),
      files: Number(row.files),
    })) satisfies AdminOverviewUser[],
    recentUsers: recentUsers.map((row) => ({
      username: row.username as string,
      role: row.role === "admin" ? "admin" : "user",
      createdAt: new Date(row.created_at).toISOString(),
    })) satisfies AdminOverviewRecent[],
  };
}
