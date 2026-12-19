import { execute } from "./db";
import { migrate } from "./schema";

export async function insertDevice(id: string, userId: string, name: string, tokenHash: string) {
  await migrate();
  await execute(
    "INSERT INTO devices (id, user_id, name, token_hash, cursor_id, created_at) VALUES (?, ?, ?, ?, 0, NOW())",
    [id, userId, name, tokenHash],
  );
}

export async function updateDeviceCursor(deviceId: string, cursor: number) {
  await migrate();
  await execute("UPDATE devices SET cursor_id = ? WHERE id = ?", [cursor, deviceId]);
}
