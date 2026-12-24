import { corsJson, corsOptions } from "@/lib/cors";
import { requireOauth } from "@/lib/guard";
import { findUserById } from "@/lib/users";

export async function OPTIONS(request: Request) {
  return corsOptions(request);
}

export async function GET(request: Request) {
  const auth = await requireOauth(request, "files.read");
  if ("error" in auth) return auth.error;
  const record = await findUserById(auth.user.id);
  if (!record) return corsJson(request, { error: "unauthorized" }, 401);
  return corsJson(request, { user: { id: record.id, username: record.username, email: record.email } });
}
