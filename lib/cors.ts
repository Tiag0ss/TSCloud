const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET,POST,OPTIONS",
};

export function corsHeaders() {
  return CORS_HEADERS;
}

export function withCors(response: Response) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

export function corsError(error: Response | undefined, fallback = "error") {
  return withCors(error ?? corsJson({ error: fallback }, 500));
}

export function corsJson(data: unknown, status = 200) {
  return withCors(
    Response.json(data, {
      status,
      headers: { "cache-control": "private, no-store" },
    }),
  );
}

export function corsOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
