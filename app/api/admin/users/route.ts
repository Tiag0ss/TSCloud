import { randomUUID } from "node:crypto";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { ensureRoot } from "@/lib/nodes";
import { hashPassword } from "@/lib/password";
import { isUsername, normalizeEmail } from "@/lib/identity";
import { emailTaken, insertUser, listAdminUsers, usernameTaken } from "@/lib/users";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  return json({ users: await listAdminUsers() });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const username = readString(body.username)?.trim() ?? "";
  const email = normalizeEmail(readString(body.email) ?? "");
  const password = readString(body.password) ?? "";
  const role = readString(body.role) === "admin" ? "admin" : "user";
  if (!isUsername(username) || !email || password.length < 8 || password.length > MAX_PASSWORD_LENGTH) {
    return json({ error: "invalid" }, 400);
  }
  if (await usernameTaken(username)) return json({ error: "taken" }, 409);
  if (await emailTaken(email)) return json({ error: "email_taken" }, 409);
  const id = randomUUID();
  await insertUser(id, username, email, await hashPassword(password), role);
  await ensureRoot(id);
  return json({ user: { id, username, email, role } });
}
