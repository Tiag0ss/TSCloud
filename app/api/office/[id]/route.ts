import { requireOwnedNode, requireUser } from "@/lib/guard";
import { json } from "@/lib/http";
import { isOfficeName } from "@/lib/nodes";
import { editorConfig, officeConfigured, onlyOfficeReachable } from "@/lib/office";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireOwnedNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file" || !isOfficeName(access.node.name)) {
    return json({ error: "not_office" }, 400);
  }
  if (!officeConfigured()) return json({ error: "office_unavailable" }, 503);
  const reachable = await onlyOfficeReachable();
  if (!reachable) return json({ error: "office_unavailable" }, 503);
  const editor = await editorConfig(access.node, auth.user.username, true);
  return json(editor);
}
