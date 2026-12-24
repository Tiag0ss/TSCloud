import { oauthOriginAllowed } from "./oauth";
import { trustProxy } from "./proxy";

function requestHost(request: Request) {
  if (trustProxy()) {
    const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  return request.headers.get("host")?.trim() || new URL(request.url).host;
}

export async function allowedCorsOrigin(request: Request) {
  const origin = request.headers.get("origin")?.trim() ?? "";
  if (!origin) return null;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return null;
  }
  if (parsed.username || parsed.password) return null;
  if (parsed.host === requestHost(request)) return parsed.origin;
  if (await oauthOriginAllowed(parsed.origin)) return parsed.origin;
  return null;
}

export async function corsHeaders(request: Request) {
  const origin = await allowedCorsOrigin(request);
  if (!origin) return {} as Record<string, string>;
  return {
    "access-control-allow-origin": origin,
    vary: "Origin",
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET,POST,OPTIONS",
  };
}

export async function withCors(request: Request, response: Response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(await corsHeaders(request))) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

export async function corsError(request: Request, error: Response | undefined, fallback = "error") {
  return withCors(request, error ?? (await corsJson(request, { error: fallback }, 500)));
}

export async function corsJson(request: Request, data: unknown, status = 200) {
  return withCors(
    request,
    Response.json(data, {
      status,
      headers: { "cache-control": "private, no-store" },
    }),
  );
}

export async function corsOptions(request: Request) {
  return new Response(null, { status: 204, headers: await corsHeaders(request) });
}
