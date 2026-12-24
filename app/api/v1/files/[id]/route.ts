import { corsOptions } from "@/lib/cors";
import { requireOauth } from "@/lib/guard";
import { downloadPublicFile } from "@/lib/publicFiles";

export async function OPTIONS(request: Request) {
  return corsOptions(request);
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireOauth(request, "files.read");
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const download = new URL(request.url).searchParams.get("download") === "1";
  return downloadPublicFile(auth.user, request, id, download);
}
