const progressList = document.getElementById("progress");
const summary = document.getElementById("progress-summary");

let locale = "pt";
let messages = {};
let accounts = [];

function t(key) {
  return messages[key] || key;
}

function fill(key, values) {
  return t(key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ""));
}

function applyLocale(info) {
  locale = info.locale;
  messages = info.messages;
  document.documentElement.lang = locale === "pt" ? "pt-PT" : locale;
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = t(node.getAttribute("data-i18n"));
  }
  for (const node of document.querySelectorAll("[data-i18n-label]")) {
    const label = t(node.getAttribute("data-i18n-label"));
    node.setAttribute("aria-label", label);
    node.title = label;
  }
}

function opLabel(op) {
  if (op === "upload") return t("sending");
  if (op === "delete") return t("deleting");
  if (op === "rename") return t("renaming");
  if (op === "mkdir") return t("creatingFolder");
  if (op === "download") return t("syncDownload");
  if (op === "conflict") return t("syncConflict");
  return op;
}

function errorDetail(code) {
  if (!code) return t("syncError");
  if (code === "fetch failed" || code === "fetch_failed" || String(code).startsWith("fetch_failed:")) {
    const extra = String(code).startsWith("fetch_failed:") ? ` (${String(code).slice(13)})` : "";
    return `${t("fetchFailed")}${extra}`;
  }
  const mapped = {
    too_large: "tooLarge",
    quota: "quota",
    chunk_unsupported: "chunkUnsupported",
    locked: "locked",
    credentials: "credentials",
    upload_401: "credentials",
    upload_413: "tooLarge",
    upload_404: "chunkUnsupported",
  };
  if (mapped[code]) return t(mapped[code]);
  if (messages[code]) return t(code);
  return code;
}

function statusLabel(item) {
  if (item.status === "error") {
    return fill("syncFailed", { error: errorDetail(item.error) });
  }
  if (item.status === "conflict") return t("syncConflict");
  if (item.status === "done") return t("syncDone");
  if (item.status === "running") {
    if (item.size) return `${item.sent || 0} / ${item.size}`;
    return t("syncing");
  }
  return t("waiting");
}

function accountName(id) {
  const account = accounts.find((item) => item.id === id);
  return account ? account.name || account.username : "";
}

function render(status) {
  const pending = status?.pending || 0;
  if (status?.error) summary.textContent = t("syncErrors");
  else if (pending || status?.busy) summary.textContent = fill("pendingFiles", { count: pending || status.items.length });
  else summary.textContent = t("updated");
  progressList.innerHTML = "";
  const items = (status?.items || []).filter((item) => item.status !== "done");
  if (!items.length) {
    const empty = document.createElement("li");
    empty.textContent = t("updated");
    progressList.append(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = `${opLabel(item.op)} · ${item.path}`;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `${accountName(item.accountId)} · ${statusLabel(item)}`;
    row.append(title, meta);
    progressList.append(row);
  }
}

async function boot() {
  applyLocale(await window.tscloud.locale());
  const data = await window.tscloud.list();
  accounts = data.accounts || [];
  render(await window.tscloud.syncStatus());
}

window.tscloud.onSyncStatus((status) => {
  render(status);
});
window.tscloud.onLocale(() => {
  void boot();
});
document.getElementById("win-close").onclick = () => window.close();

boot().catch(() => {
  progressList.textContent = t("loadFailed");
});
