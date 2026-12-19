import { adminOverview } from "@/lib/admin";
import { requireAdmin } from "@/lib/guard";
import { json } from "@/lib/http";

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  return json(await adminOverview());
}
