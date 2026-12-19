import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { createOauthClient, isRedirectUri, listOauthClients } from "@/lib/oauth";
import { readJsonObject, readString } from "@/lib/validate";

function readUris(value: unknown) {
  if (!Array.isArray(value)) return null;
  const uris = value.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
  if (uris.length === 0 || uris.length > 8 || uris.some((item) => item.length > 500 || !isRedirectUri(item))) return null;
  return uris;
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  return json({ clients: await listOauthClients(auth.user.id) });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const name = readString(body.name)?.trim() ?? "";
  const redirectUris = readUris(body.redirectUris);
  if (!name || name.length > 120 || !redirectUris) return json({ error: "invalid" }, 400);
  const client = await createOauthClient(auth.user.id, name, redirectUris);
  return json({ client });
}
