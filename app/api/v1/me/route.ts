import { corsJson, corsOptions } from "@/lib/cors";
import { requireOauth } from "@/lib/guard";
import { findUserById } from "@/lib/users";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(request: Request) {
  const auth = await requireOauth(request, "files.read");
  if ("error" in auth) return auth.error;
  const record = await findUserById(auth.user.id);
  if (!record) return corsJson({ error: "unauthorized" }, 401);
  return corsJson({ user: { id: record.id, username: record.username, email: record.email } });
}
