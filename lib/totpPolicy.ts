import { findUserById } from "./users";
import { requireUserTotp } from "./settings";

export async function totpSetupRequired(userId: string) {
  const user = await findUserById(userId);
  if (!user || user.totpEnabled) return false;
  if (user.role === "admin") return true;
  return requireUserTotp();
}

export function allowsPendingTotp(request: Request) {
  const path = new URL(request.url).pathname;
  return path === "/api/auth" || path === "/api/auth/totp" || path === "/api/auth/activity";
}
