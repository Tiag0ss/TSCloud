import { purgeUser } from "@/lib/accounts";
import { MAX_PASSWORD_LENGTH } from "@/lib/config";
import { requireAdmin } from "@/lib/guard";
import { json, refuseCrossSite } from "@/lib/http";
import { normalizeEmail } from "@/lib/identity";
import { hashPassword } from "@/lib/password";
import { clearTwoFactor } from "@/lib/twoFactor";
import { countAdmins, emailTaken, findUserById, setUserDisabled, setUserEmail, setUserPassword, setUserQuota, setUserRole } from "@/lib/users";
import { readJsonObject, readNumber } from "@/lib/validate";

function publicAdminUser(user: NonNullable<Awaited<ReturnType<typeof findUserById>>>) {
  return { id: user.id, username: user.username, email: user.email, role: user.role, disabled: user.disabled, quotaBytes: user.quotaBytes, totpEnabled: user.totpEnabled };
}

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
  if (typeof body.email === "string") {
    const email = normalizeEmail(body.email);
    if (!email) return json({ error: "invalid" }, 400);
    if (await emailTaken(email, id)) return json({ error: "email_taken" }, 409);
    await setUserEmail(id, email);
  }
  if (typeof body.password === "string") {
    if (body.password.length < 8 || body.password.length > MAX_PASSWORD_LENGTH) return json({ error: "invalid" }, 400);
    await setUserPassword(id, await hashPassword(body.password));
  }
  if (body.totp === false) await clearTwoFactor(id);
  if ("quotaBytes" in body) {
    if (body.quotaBytes === null) await setUserQuota(id, null);
    else {
      const quota = readNumber(body.quotaBytes);
      if (quota === undefined || !Number.isInteger(quota) || quota < 0) return json({ error: "invalid" }, 400);
      await setUserQuota(id, quota);
    }
  }
  const fresh = await findUserById(id);
  return json({ user: fresh ? publicAdminUser(fresh) : null });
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
