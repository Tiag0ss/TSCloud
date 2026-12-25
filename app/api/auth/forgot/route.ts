import { json, refuseCrossSite } from "@/lib/http";
import { refuseIfMasterUnavailable } from "@/lib/masterKey";
import { isUsername, looksLikeEmail, normalizeEmail } from "@/lib/identity";
import { requestOrigin } from "@/lib/origin";
import { requestPasswordReset } from "@/lib/passwordReset";
import { clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { migrate } from "@/lib/schema";
import { readJsonObject, readString } from "@/lib/validate";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  await migrate();
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const identifier = readString(body.username)?.trim() ?? "";
  const valid = isUsername(identifier) || (looksLikeEmail(identifier) && Boolean(normalizeEmail(identifier)));
  if (!valid) return json({ error: "invalid" }, 400);
  const attemptKey = `${clientAddress(request)}:forgot:${identifier.toLowerCase()}`;
  if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  await noteFailure(attemptKey);
  await requestPasswordReset(identifier, requestOrigin(request));
  return json({ ok: true });
}
