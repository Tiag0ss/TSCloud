import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { corsJson, corsOptions } from "@/lib/cors";
import { clientSecretOk, exchangeAuthCode, refreshAccessToken } from "@/lib/oauth";

function clientCredentials(request: Request, body: URLSearchParams) {
  const header = request.headers.get("authorization");
  if (header?.startsWith("Basic ")) {
    try {
      const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
      const split = decoded.indexOf(":");
      if (split > 0) return { id: decoded.slice(0, split), secret: decoded.slice(split + 1) };
    } catch {
      return { id: "", secret: "" };
    }
  }
  return { id: body.get("client_id")?.trim() ?? "", secret: body.get("client_secret") ?? "" };
}

export async function OPTIONS(request: Request) {
  return corsOptions(request);
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  let body: URLSearchParams;
  if (contentType.includes("application/json")) {
    const value: unknown = await request.json().catch(() => null);
    if (!value || typeof value !== "object" || Array.isArray(value)) return corsJson(request, { error: "invalid_request" }, 400);
    body = new URLSearchParams();
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (typeof item === "string") body.set(key, item);
    }
  } else {
    body = new URLSearchParams(await request.text());
  }
  const grant = body.get("grant_type") ?? "";
  const client = clientCredentials(request, body);
  const attemptKey = `${clientAddress(request)}:oauth-token:${client.id || "unknown"}`;
  if (await tooManyAttempts(attemptKey, 30)) return corsJson(request, { error: "temporarily_unavailable" }, 429);
  if (!client.id || !(await clientSecretOk(client.id, client.secret))) {
    await noteFailure(attemptKey);
    return corsJson(request, { error: "invalid_client" }, 401);
  }
  await clearFailures(attemptKey);
  if (grant === "authorization_code") {
    const code = body.get("code") ?? "";
    const redirectUri = body.get("redirect_uri") ?? "";
    const verifier = body.get("code_verifier") ?? "";
    if (!code || !redirectUri || verifier.length < 43 || verifier.length > 128) {
      return corsJson(request, { error: "invalid_request" }, 400);
    }
    const tokens = await exchangeAuthCode({ clientId: client.id, code, redirectUri, verifier });
    if (!tokens) return corsJson(request, { error: "invalid_grant" }, 400);
    return corsJson(request, tokens);
  }
  if (grant === "refresh_token") {
    const refresh = body.get("refresh_token") ?? "";
    if (!refresh) return corsJson(request, { error: "invalid_request" }, 400);
    const tokens = await refreshAccessToken(client.id, refresh);
    if (!tokens) return corsJson(request, { error: "invalid_grant" }, 400);
    return corsJson(request, tokens);
  }
  return corsJson(request, { error: "unsupported_grant_type" }, 400);
}
