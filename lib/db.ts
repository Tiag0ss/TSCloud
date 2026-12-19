import mysql, { type Pool, type ResultSetHeader, type RowDataPacket } from "mysql2/promise";
import { dbConfig } from "./config";

const cache = globalThis as unknown as { tscloudPool?: Pool };

export function pool() {
  if (!cache.tscloudPool) {
    const cfg = dbConfig();
    cache.tscloudPool = mysql.createPool({
      host: cfg.host,
      port: cfg.port,
      user: cfg.user,
      password: cfg.password,
      database: cfg.database,
      connectionLimit: 8,
      charset: "utf8mb4",
      allowPublicKeyRetrieval: true,
    });
  }
  return cache.tscloudPool;
}

type SqlParam = string | number | boolean | Date | Buffer | null;

export async function query<T extends RowDataPacket[]>(sql: string, params: SqlParam[] = []) {
  const [rows] = await pool().query<T>(sql, params);
  return rows;
}

export async function execute(sql: string, params: SqlParam[] = []) {
  const [result] = await pool().execute<ResultSetHeader>(sql, params);
  return result;
}
