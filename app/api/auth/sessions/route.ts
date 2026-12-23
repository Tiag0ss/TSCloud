import { SESSION_COOKIE } from "@/lib/config";
import { listUserDevices, revokeUserDevice } from "@/lib/devices";
import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { listUserSessions, revokeUserSession } from "@/lib/session";
import { readJsonObject, readString } from "@/lib/validate";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const sessions = await listUserSessions(auth.user.id, auth.user.sessionId);
  const devices = await listUserDevices(auth.user.id);
  return json({ sessions, devices });
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const kind = readString(body.kind);
  const id = readString(body.id)?.trim() ?? "";
  if (!id || (kind !== "session" && kind !== "device")) return json({ error: "invalid" }, 400);

  if (kind === "session") {
    if (id === auth.user.sessionId) {
      const cookie = request.headers.get("cookie") ?? "";
      const match = cookie.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`));
      const revoked = await revokeUserSession(auth.user.id, id);
      if (!revoked) return json({ error: "not_found" }, 404);
      const res = json({ ok: true, current: true });
      if (match?.[1]) {
        const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
        const https = forwarded ? forwarded === "https" : new URL(request.url).protocol === "https:";
        res.headers.append(
          "set-cookie",
          `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${https ? "; Secure" : ""}`,
        );
      }
      return res;
    }
    if (!(await revokeUserSession(auth.user.id, id))) return json({ error: "not_found" }, 404);
    return json({ ok: true });
  }

  if (!(await revokeUserDevice(auth.user.id, id))) return json({ error: "not_found" }, 404);
  return json({ ok: true });
}
