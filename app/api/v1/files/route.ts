import { corsJson, corsOptions } from "@/lib/cors";
import { requireOauth } from "@/lib/guard";
import { uploadPublicBlob, uploadPublicFile } from "@/lib/publicFiles";

export async function OPTIONS() {
  return corsOptions();
}

export async function POST(request: Request) {
  const auth = await requireOauth(request, "files.write");
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const file = form.get("file");
    const parentId = String(form.get("parentId") ?? url.searchParams.get("parentId") ?? "");
    if (!(file instanceof File)) return corsJson({ error: "invalid" }, 400);
    const name = String(form.get("name") ?? file.name).trim();
    return uploadPublicBlob(auth.user, parentId, name, file);
  }
  const name = url.searchParams.get("name")?.trim() ?? "";
  const parentId = url.searchParams.get("parentId") ?? "";
  return uploadPublicFile(auth.user, request, parentId, name);
}
