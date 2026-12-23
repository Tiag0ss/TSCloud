import { SESSION_COOKIE } from "./config";
import { trustProxy } from "./proxy";

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

function requestHost(request: Request) {
  if (trustProxy()) {
    const forwarded = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    if (forwarded) return forwarded;
  }
  return request.headers.get("host")?.trim() || new URL(request.url).host;
}

export function refuseCrossSite(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  if (authorization.startsWith("Bearer ")) return null;

  const host = requestHost(request);
  const origin = request.headers.get("origin")?.trim() ?? "";
  if (origin) {
    try {
      if (new URL(origin).host !== host) return json({ error: "forbidden" }, 403);
    } catch {
      return json({ error: "forbidden" }, 403);
    }
  }

  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return json({ error: "forbidden" }, 403);
  }

  if (!origin) {
    const cookie = request.headers.get("cookie") ?? "";
    const hasSession = new RegExp(`(?:^|; )${SESSION_COOKIE}=`).test(cookie);
    if (hasSession && site !== "same-origin" && site !== "none") {
      return json({ error: "forbidden" }, 403);
    }
  }
  return null;
}

export function badName(name: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed === "." || trimmed === ".." || trimmed.includes("/") || trimmed.includes("\\") || trimmed.length > 180) {
    return true;
  }
  return false;
}
