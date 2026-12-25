import { Readable, Transform } from "node:stream";
import { encryptAuthPayload } from "./authCrypto.mjs";

export async function login(server, username, password, name, extra = {}) {
  const body = extra.challenge
    ? { challenge: extra.challenge, totp: extra.totp, name }
    : { username, password, name };
  const encryptedPayload = await encryptAuthPayload(server, body);
  const res = await fetch(`${server}/api/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ encryptedPayload }),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.error === "totp_required" && typeof data.challenge === "string") {
    const error = new Error("totp_required");
    error.challenge = data.challenge;
    throw error;
  }
  if (res.status === 401 && data.error === "totp") throw new Error("bad_totp");
  if (res.status === 401 && data.error === "credentials") throw new Error("credentials");
  if (res.status === 403 && data.error === "locked") throw new Error("locked");
  if (res.status === 403 && data.error === "disabled") throw new Error("disabled");
  if (res.status === 403 && data.error === "totp_setup_required") throw new Error("totp_setup_required");
  if (res.status === 429) throw new Error("too_many");
  if (res.status === 400 && data.error === "encryption_required") throw new Error("encryption");
  if (extra.challenge && res.status === 400) throw new Error("bad_totp");
  if (!res.ok) throw new Error("login");
  return data;
}

export async function api(account, pathname, init = {}) {
  const res = await fetch(`${account.server}${pathname}`, {
    ...init,
    headers: { authorization: `Bearer ${account.token}`, ...(init.headers || {}) },
  });
  return res;
}

export async function snapshot(account, since = 0) {
  const res = await api(account, `/api/sync?since=${since}`);
  if (res.status === 403) {
    const data = await res.json().catch(() => ({}));
    if (data.error === "totp_setup_required") throw new Error("totp_setup_required");
  }
  if (!res.ok) throw new Error("sync");
  const snap = await res.json();
  const { revealSnapshot } = await import("./vaultSession.mjs");
  return revealSnapshot(account, snap);
}

export async function unlockProtectedFolder(account, folderId, password, extra = {}) {
  const encryptedPayload = await encryptAuthPayload(account.server, { folderId, password, ...extra });
  const res = await api(account, "/api/sync/unlock", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ encryptedPayload }),
  });
  if (res.status === 403) throw new Error("bad_password");
  if (res.status === 429) throw new Error("too_many");
  if (!res.ok) throw new Error("unlock");
}

export async function lockProtectedFolder(account, folderId) {
  const res = await api(account, `/api/sync/unlock?folderId=${encodeURIComponent(folderId)}`, { method: "DELETE" });
  if (!res.ok) throw new Error("unlock");
}

export async function downloadFile(account, id) {
  const res = await api(account, `/api/files/${id}?download=1`);
  if (res.status === 423) throw new Error("locked");
  if (!res.ok) throw new Error("download");
  return {
    buf: Buffer.from(await res.arrayBuffer()),
    sealed: res.headers.get("x-tscloud-sealed") === "1",
    vaultId: res.headers.get("x-tscloud-vault") || "",
  };
}

export async function uploadFile(account, rel, body, baseVersion = 0, extra = {}) {
  const query = new URLSearchParams({ path: rel, baseVersion: String(baseVersion) });
  if (extra.parentId) query.set("parentId", extra.parentId);
  if (extra.sealedName) {
    query.set("sealedName", extra.sealedName);
    query.set("nameHash", extra.nameHash);
    if (extra.mime) query.set("mime", extra.mime);
  }
  if (extra.sealed) {
    query.set("sealed", "1");
    query.set("plainSize", String(extra.plainSize ?? extra.size ?? body.length ?? 0));
    if (extra.plainSha) query.set("plainSha", extra.plainSha);
  }
  if (typeof extra.mtime === "number" && Number.isFinite(extra.mtime) && extra.mtime > 0) {
    query.set("mtime", String(Math.trunc(extra.mtime)));
  }
  const stream = body && typeof body.pipe === "function";
  const headers = {};
  if (typeof extra.size === "number") headers["content-length"] = String(extra.size);
  let payload = body;
  if (stream && typeof extra.onProgress === "function") {
    let sent = 0;
    payload = body.pipe(
      new Transform({
        transform(chunk, _encoding, callback) {
          sent += chunk.length;
          extra.onProgress(sent);
          callback(null, chunk);
        },
      }),
    );
  }
  const sending = payload && typeof payload.pipe === "function";
  const res = await api(
    account,
    `/api/sync/upload?${query.toString()}`,
    {
      method: "POST",
      body: sending ? Readable.toWeb(payload) : payload,
      headers,
      ...(sending ? { duplex: "half" } : {}),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (res.status === 423) throw new Error("locked");
  if (!res.ok) throw new Error(data.error || "upload");
  return data;
}

export async function makeFolder(account, rel, extra = {}) {
  const query = extra.parentId
    ? new URLSearchParams({
        parentId: extra.parentId,
        sealedName: extra.sealedName,
        nameHash: extra.nameHash,
      })
    : new URLSearchParams({ path: rel });
  const res = await api(account, `/api/sync/mkdir?${query.toString()}`, { method: "POST" });
  if (res.status === 423) throw new Error("locked");
  if (!res.ok) throw new Error("mkdir");
  return res.json();
}

export async function deleteNode(account, id) {
  const res = await api(account, `/api/nodes/${id}`, { method: "DELETE" });
  if (res.status === 423) throw new Error("locked");
  if (!res.ok && res.status !== 404) throw new Error("delete");
}

export async function renameNode(account, id, name, parentId, extra = {}) {
  const body = { ...extra };
  if (name) body.name = name;
  if (parentId) body.parentId = parentId;
  const res = await api(account, `/api/nodes/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("rename");
  return res.json();
}
