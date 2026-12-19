export const USERNAME_RE = /^[a-zA-Z0-9._-]{3,64}$/;

export function isUsername(value: string) {
  return USERNAME_RE.test(value);
}

export function normalizeEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length < 5 || email.length > 255) return null;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return null;
  return email;
}

export function looksLikeEmail(value: string) {
  return value.includes("@");
}
