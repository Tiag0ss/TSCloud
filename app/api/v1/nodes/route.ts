import { corsError, corsJson, corsOptions } from "@/lib/cors";
import { requireOauth } from "@/lib/guard";
import { listPublicNodes } from "@/lib/publicFiles";

export async function OPTIONS() {
  return corsOptions();
}

export async function GET(request: Request) {
  const auth = await requireOauth(request, "files.read");
  if ("error" in auth) return auth.error;
  const parentId = new URL(request.url).searchParams.get("parentId");
  const result = await listPublicNodes(auth.user, parentId);
  if ("error" in result) return corsError(result.error);
  return corsJson(result);
}
