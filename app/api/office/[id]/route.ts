import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { json } from "@/lib/http";
import { isOfficeName } from "@/lib/nodes";
import { inVault } from "@/lib/vault";
import { editorConfig, officeConfigured, onlyOfficeReachable } from "@/lib/office";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const access = await requireAccessibleNode(auth.user, id);
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "file" || !isOfficeName(access.node.name)) {
    return json({ error: "not_office" }, 400);
  }
  if (access.node.contentSealed || (await inVault(access.node))) return json({ error: "vault_office" }, 400);
  if (!(await officeConfigured())) return json({ error: "office_unavailable" }, 503);
  const reachable = await onlyOfficeReachable();
  if (!reachable) return json({ error: "office_unavailable" }, 503);
  const view = new URL(request.url).searchParams.get("mode") === "view" || access.access === "read";
  const editor = await editorConfig(access.node, auth.user.username, !view);
  return json(editor);
}
