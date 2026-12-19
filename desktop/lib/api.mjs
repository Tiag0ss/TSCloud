export async function login(server, username, password, name) {
  const res = await fetch(`${server}/api/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password, name }),
  });
  if (!res.ok) throw new Error("login");
  return res.json();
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
  if (!res.ok) throw new Error("sync");
  return res.json();
}

export async function downloadFile(account, id) {
  const res = await api(account, `/api/files/${id}?download=1`);
  if (res.status === 423) throw new Error("locked");
  if (!res.ok) throw new Error("download");
  return Buffer.from(await res.arrayBuffer());
}

export async function uploadFile(account, rel, buf, baseVersion = 0) {
  const res = await api(
    account,
    `/api/sync/upload?path=${encodeURIComponent(rel)}&baseVersion=${baseVersion}`,
    { method: "POST", body: buf },
  );
  const data = await res.json().catch(() => ({}));
  if (res.status === 423) throw new Error("locked");
  if (!res.ok) throw new Error(data.error || "upload");
  return data;
}

export async function makeFolder(account, rel) {
  const res = await api(account, `/api/sync/mkdir?path=${encodeURIComponent(rel)}`, { method: "POST" });
  if (res.status === 423) throw new Error("locked");
  if (!res.ok) throw new Error("mkdir");
  return res.json();
}

export async function deleteNode(account, id) {
  const res = await api(account, `/api/nodes/${id}`, { method: "DELETE" });
  if (res.status === 423) throw new Error("locked");
  if (!res.ok && res.status !== 404) throw new Error("delete");
}

export async function renameNode(account, id, name, parentId) {
  const body = {};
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
