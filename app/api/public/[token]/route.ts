import { createHmac, timingSafeEqual } from "node:crypto";
import { readEncryptedAuthBody } from "@/lib/authEncryption";
import { blobPath, decryptFile, masterKey, sha256Hex } from "@/lib/crypto";
import { json, refuseCrossSite } from "@/lib/http";
import { refuseIfMasterUnavailable } from "@/lib/masterKey";
import { findShareRecord, shareExpired } from "@/lib/shares";
import {
  fileKeyOf,
  getNode,
  listChildren,
  readFileBytes,
  toPublic,
  writeFileNode,
} from "@/lib/nodes";
import { passwordLengthOk, verifyPassword } from "@/lib/password";
import { clearFailures, clientAddress, noteFailure, tooManyAttempts } from "@/lib/attempts";
import { requestIsHttps } from "@/lib/proxy";
import { QuotaExceeded } from "@/lib/quota";
import { contentLengthTooLarge, readLimitedText, UploadTooLarge } from "@/lib/upload";
import { readJsonObject, readString } from "@/lib/validate";

function shareCookieName(token: string) {
  return `tscloud_s_${sha256Hex(token).slice(0, 16)}`;
}

async function shareUnlockValue(token: string, passwordHash: string) {
  const master = await masterKey();
  return createHmac("sha256", master).update(`share:${token}:${passwordHash}`).digest("hex");
}

function readCookie(request: Request, name: string) {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return match?.[1] ?? "";
}

function shareCookie(request: Request, name: string, value: string, maxAge: number) {
  const https = requestIsHttps(request);
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${https ? "; Secure" : ""}`;
}

async function shareUnlocked(request: Request, token: string, passwordHash: string | null) {
  if (!passwordHash) return true;
  const expected = await shareUnlockValue(token, passwordHash);
  const got = readCookie(request, shareCookieName(token));
  if (!got || got.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  const { token } = await context.params;
  const share = await findShareRecord(token);
  if (!share) return json({ error: "not_found" }, 404);
  if (shareExpired(share)) return json({ error: "expired" }, 410);
  if (!share.passwordHash) return json({ ok: true });
  const raw = await readJsonObject(request);
  if (!raw) return json({ error: "invalid" }, 400);
  let body: Record<string, unknown>;
  try {
    body = readEncryptedAuthBody(raw);
  } catch {
    return json({ error: "encryption_required" }, 400);
  }
  const password = readString(body.password) ?? "";
  const attemptKey = `${clientAddress(request)}:share:${token}`;
  if (await tooManyAttempts(attemptKey)) return json({ error: "too_many" }, 429);
  if (!passwordLengthOk(password) || !(await verifyPassword(password, share.passwordHash))) {
    await noteFailure(attemptKey);
    return json({ error: "password_required", needsPassword: true }, 401);
  }
  await clearFailures(attemptKey);
  const res = json({ ok: true });
  res.headers.append(
    "set-cookie",
    shareCookie(request, shareCookieName(token), await shareUnlockValue(token, share.passwordHash), 12 * 60 * 60),
  );
  return res;
}

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  const { token } = await context.params;
  const share = await findShareRecord(token);
  if (!share) return json({ error: "not_found" }, 404);
  if (shareExpired(share)) return json({ error: "expired" }, 410);
  const unlocked = await shareUnlocked(request, token, share.passwordHash);
  if (!unlocked) return json({ error: "password_required", needsPassword: true }, 401);
  const node = await getNode(share.nodeId);
  if (!node || node.trashedAt) return json({ error: "not_found" }, 404);
  const { shareBlocked } = await import("@/lib/vault");
  if (await shareBlocked(node) || node.contentSealed) return json({ error: "not_found" }, 404);
  const url = new URL(request.url);
  if (url.searchParams.get("download") === "1" && node.kind === "file") {
    const key = await fileKeyOf(node);
    const iterator = decryptFile(blobPath(node.id), key);
    const stream = new ReadableStream({
      async pull(controller) {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      },
    });
    return new Response(stream, {
      headers: {
        "content-type": node.mime,
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(node.name)}`,
        "cache-control": "private, no-store",
      },
    });
  }
  if (node.kind === "file") {
    const text = /\.(txt|md|csv|json)$/i.test(node.name) ? (await readFileBytes(node)).toString("utf8") : null;
    return json({ node: toPublic(node, false), permission: share.permission, text });
  }
  const children = await listChildren(node.ownerId, node.id);
  return json({
    node: toPublic(node, false),
    permission: share.permission,
    children: children.map((child) => toPublic(child, Boolean(child.passwordHash))),
  });
}

export async function PUT(request: Request, context: { params: Promise<{ token: string }> }) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const unavailable = await refuseIfMasterUnavailable();
  if (unavailable) return unavailable;
  const { token } = await context.params;
  const share = await findShareRecord(token);
  if (!share) return json({ error: "not_found" }, 404);
  if (shareExpired(share)) return json({ error: "expired" }, 410);
  if (share.permission !== "edit") return json({ error: "read_only" }, 403);
  const unlocked = await shareUnlocked(request, token, share.passwordHash);
  if (!unlocked) return json({ error: "password_required" }, 401);
  const node = await getNode(share.nodeId);
  if (!node || node.trashedAt || node.kind !== "file" || node.contentSealed) return json({ error: "not_file" }, 400);
  if (contentLengthTooLarge(request)) return json({ error: "too_large" }, 413);
  try {
    const text = await readLimitedText(request);
    const bytes = Buffer.from(text, "utf8");
    const saved = await writeFileNode({
      ownerId: node.ownerId,
      parentId: node.parentId!,
      name: node.name,
      mime: node.mime,
      source: (async function* () { yield bytes; })(),
      existing: node,
    });
    return json({ node: toPublic(saved, false) });
  } catch (error) {
    if (error instanceof UploadTooLarge || (error instanceof Error && error.message === "too_large")) {
      return json({ error: "too_large" }, 413);
    }
    if (error instanceof QuotaExceeded) return json({ error: "quota" }, 413);
    throw error;
  }
}
