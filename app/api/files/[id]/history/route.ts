import { json } from "@/lib/http";
import { listFileVersions } from "@/lib/history";
import { requireAccessibleNode, requireUser } from "@/lib/guard";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file") return json({ error: "not_file" }, 400);
  const versions = await listFileVersions(access.node);
  return json({
    node: { id: access.node.id, name: access.node.name },
    versions: versions.map((version) => ({
      id: version.id,
      version: version.version,
      mime: version.mime,
      size: version.size,
      createdAt: version.createdAt,
      current: version.current,
      available: version.available,
    })),
  });
}
