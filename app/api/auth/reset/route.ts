import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { json, refuseCrossSite } from "@/lib/http";
import { consumePasswordReset, passwordResetValid } from "@/lib/passwordReset";
import { clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET(request: Request) {
  await migrate();
  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  return json({ valid: await passwordResetValid(token) });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  await migrate();
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  let body: Record<string, unknown>;
  try {
    body = readEncryptedAuthBody(raw);
  } catch {
    return json({ error: "encryption_required" }, 400);
  }
  const token = readString(body.token)?.trim() ?? "";
  const password = readString(body.password) ?? "";
  if (password.length < 8 || password.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
  const attemptKey = `${clientAddress(request)}:reset:${token.slice(0, 12)}`;
  if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  if (!(await consumePasswordReset(token, password))) {
    await noteFailure(attemptKey);
    return json({ error: "invalid_token" }, 400);
  }
  return json({ ok: true });
}
