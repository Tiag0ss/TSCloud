import { requireAdmin } from "@/lib/guard";
import { json } from "@/lib/http";
import { listProtectedFolders } from "@/lib/nodes";
import { findUserById } from "@/lib/users";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const user = await findUserById(id);
  if (!user) return json({ error: "not_found" }, 404);
  return json({ folders: await listProtectedFolders(id) });
}
