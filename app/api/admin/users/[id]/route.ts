import { purgeUser } from "@/lib/accounts";
import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { countAdmins, findUserById, setUserDisabled, setUserRole } from "@/lib/users";
import { readJsonObject } from "@/lib/validate";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  const target = await findUserById(id);
  if (!target) return json({ error: "not_found" }, 404);
  const body = await readJsonObject(request);
  if (!body) return json({ error: "invalid" }, 400);
  if (typeof body.disabled === "boolean") {
    if (id === auth.user.id) return json({ error: "self" }, 400);
    if (body.disabled && target.role === "admin" && (await countAdmins()) <= 1) {
      return json({ error: "last_admin" }, 400);
    }
    await setUserDisabled(id, body.disabled);
  }
  if (body.role === "admin" || body.role === "user") {
    if (body.role === "user" && target.role === "admin" && (await countAdmins()) <= 1) {
      return json({ error: "last_admin" }, 400);
    }
    await setUserRole(id, body.role);
  }
  const fresh = await findUserById(id);
  return json({
    user: fresh
      ? { id: fresh.id, username: fresh.username, role: fresh.role, disabled: fresh.disabled }
      : null,
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const auth = await requireAdmin(request);
  if ("error" in auth) return auth.error;
  const { id } = await context.params;
  if (id === auth.user.id) return json({ error: "self" }, 400);
  const target = await findUserById(id);
  if (!target) return json({ error: "not_found" }, 404);
  if (target.role === "admin" && (await countAdmins()) <= 1) return json({ error: "last_admin" }, 400);
  await purgeUser(id);
  return json({ ok: true });
}
