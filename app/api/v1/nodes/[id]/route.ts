import { corsError, corsJson, corsOptions } from "@/lib/cors";
import { requireAccessibleNode, requireOauth } from "@/lib/guard";
import { publicNode } from "@/lib/publicFiles";

export async function OPTIONS(request: Request) {
  return corsOptions(request);
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireOauth(request, "files.read");
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return corsError(request, access.error);
  return corsJson(request, { node: await publicNode(auth.user, access.node, access.locked, access.access) });
}
