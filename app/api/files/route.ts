import { blankOffice } from "@/lib/blank";
import { badName, json, refuseCrossSite } from "@/lib/http";
import { ensureRoot, findChild, mimeFor, toPublic, writeFileNode } from "@/lib/nodes";
import { requireAccessibleNode, requireUser } from "@/lib/guard";
import { contentLengthTooLarge, limitedBody, UploadTooLarge } from "@/lib/upload";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireUser(request);
  if ("error" in auth) return auth.error;
  const url = new URL(request.url);
  const name = url.searchParams.get("name")?.trim() ?? "";
  if (badName(name)) return json({ error: "bad_name" }, 400);
  const root = await ensureRoot(auth.user.id);
  const parentId = url.searchParams.get("parentId") || root.id;
  if (parentId === "home") {
    const existing = await findChild(auth.user.id, null, name);
    if (existing && existing.kind !== "file") return json({ error: "exists" }, 409);
    if (existing && (url.searchParams.get("blank") === "1" || url.searchParams.get("create") === "1")) {
      return json({ error: "exists" }, 409);
    }
    if (contentLengthTooLarge(request)) return json({ error: "too_large" }, 413);
    const blank = url.searchParams.get("blank") === "1" ? blankOffice(name) : null;
    try {
      const node = await writeFileNode({
        ownerId: auth.user.id,
        parentId: null,
        name,
        mime: mimeFor(name),
        source: blank ? (async function* () { yield blank; })() : limitedBody(request),
        existing,
      });
      return json({ node: toPublic(node, false) });
    } catch (error) {
      if (error instanceof UploadTooLarge || (error instanceof Error && error.message === "too_large")) {
        return json({ error: "too_large" }, 413);
      }
      throw error;
    }
  }
  const access = await requireAccessibleNode(auth.user, parentId, "write");
  if ("error" in access) return access.error;
  if (access.locked || access.node.kind !== "folder") return json({ error: "locked" }, 423);
  const existing = await findChild(access.node.ownerId, parentId, name);
  if (existing && existing.kind !== "file") return json({ error: "exists" }, 409);
  if (existing && (url.searchParams.get("blank") === "1" || url.searchParams.get("create") === "1")) {
    return json({ error: "exists" }, 409);
  }
  if (contentLengthTooLarge(request)) return json({ error: "too_large" }, 413);
  const blank = url.searchParams.get("blank") === "1" ? blankOffice(name) : null;
  try {
    const node = await writeFileNode({
      ownerId: access.node.ownerId,
      parentId,
      name,
      mime: mimeFor(name),
      source: blank ? (async function* () { yield blank; })() : limitedBody(request),
      existing,
    });
    return json({ node: toPublic(node, false) });
  } catch (error) {
    if (error instanceof UploadTooLarge || (error instanceof Error && error.message === "too_large")) {
      return json({ error: "too_large" }, 413);
    }
    throw error;
  }
}
