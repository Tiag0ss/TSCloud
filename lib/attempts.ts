const WINDOW_MS = 15 * 60 * 1000;
const LIMIT = 8;

const hits = new Map<string, { count: number; reset: number }>();

function prune(now: number) {
  if (hits.size < 5000) return;
  for (const [key, value] of hits) {
    if (value.reset <= now) hits.delete(key);
  }
}

export function clientAddress(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "local";
}

export function tooManyAttempts(key: string, limit = LIMIT) {
  const now = Date.now();
  prune(now);
  const current = hits.get(key);
  if (!current || current.reset <= now) return false;
  return current.count >= limit;
}

export function noteFailure(key: string) {
  const now = Date.now();
  const current = hits.get(key);
  if (!current || current.reset <= now) {
    hits.set(key, { count: 1, reset: now + WINDOW_MS });
    return;
  }
  current.count += 1;
}

export function clearFailures(key: string) {
  hits.delete(key);
}
