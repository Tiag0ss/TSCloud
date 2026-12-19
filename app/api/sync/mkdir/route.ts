import { badName, json, refuseCrossSite } from "@/lib/http";
import { toPublic } from "@/lib/nodes";
import { requireUser } from "@/lib/guard";
import { ensureSyncFolders } from "@/lib/sync";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const rel = url.searchParams.get("path") ?? "";
  const parts = rel.split("/").filter(Boolean);
  if (!parts.length || parts.some((part) => badName(part))) return json({ error: "bad_name" }, 400);
  try {
    const folder = await ensureSyncFolders(auth.user.id, parts, auth.user.sessionId);
    return json({ node: toPublic(folder, false) });
  } catch (error) {
    if (error instanceof Error && error.message === "locked") return json({ error: "locked" }, 423);
    if (error instanceof Error && error.message === "not_folder") return json({ error: "not_folder" }, 400);
    throw error;
  }
}
