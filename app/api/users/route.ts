import { json } from "@/lib/http";
import { requireUser } from "@/lib/guard";
import { listShareableUsernames } from "@/lib/users";

export async function GET(request: Request) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  return json({ users: await listShareableUsernames(auth.user.id) });
}
