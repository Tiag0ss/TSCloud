import { requireUser } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { findOauthClient, issueAuthCode, normalizeScope } from "@/lib/oauth";
import { readJsonObject, readString } from "@/lib/validate";

function readAuthorize(url: URL) {
  return {
    clientId: url.searchParams.get("client_id")?.trim() ?? "",
    redirectUri: url.searchParams.get("redirect_uri")?.trim() ?? "",
    responseType: url.searchParams.get("response_type")?.trim() ?? "",
    scope: url.searchParams.get("scope"),
    state: url.searchParams.get("state") ?? "",
    challenge: url.searchParams.get("code_challenge")?.trim() ?? "",
    method: url.searchParams.get("code_challenge_method")?.trim() ?? "",
  };
}

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const input = readAuthorize(new URL(request.url));
  const scope = normalizeScope(input.scope);
  const client = input.clientId ? await findOauthClient(input.clientId) : null;
  if (
    input.responseType !== "code" ||
    !client ||
    !client.redirectUris.includes(input.redirectUri) ||
    !scope ||
    input.method !== "S256" ||
    input.challenge.length < 43 ||
    input.challenge.length > 128
  ) {
    return json({ error: "invalid" }, 400);
  }
  return json({ client: { id: client.id, name: client.name }, scope, redirectUri: input.redirectUri, state: input.state });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  const clientId = readString(body.clientId)?.trim() ?? "";
  const redirectUri = readString(body.redirectUri)?.trim() ?? "";
  const state = readString(body.state) ?? "";
  const challenge = readString(body.codeChallenge)?.trim() ?? "";
  const method = readString(body.codeChallengeMethod)?.trim() ?? "";
  const scope = normalizeScope(readString(body.scope));
  const approve = body.approve === true;
  const client = clientId ? await findOauthClient(clientId) : null;
  if (!client || !client.redirectUris.includes(redirectUri) || !scope || method !== "S256" || challenge.length < 43) {
    return json({ error: "invalid" }, 400);
  }
  const next = new URL(redirectUri);
  if (state) next.searchParams.set("state", state);
  if (!approve) {
    next.searchParams.set("error", "access_denied");
    return json({ redirect: next.toString() });
  }
  const code = await issueAuthCode({
    clientId,
    userId: auth.user.id,
    redirectUri,
    scope,
    codeChallenge: challenge,
  });
  next.searchParams.set("code", code);
  return json({ redirect: next.toString() });
}
