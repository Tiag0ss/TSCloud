export function trustProxy() {
  const value = process.env.TRUST_PROXY?.trim().toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

export function requestIsHttps(request: Request) {
  if (trustProxy()) {
    const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    if (forwarded) return forwarded === "https";
  }
  return new URL(request.url).protocol === "https:";
}
