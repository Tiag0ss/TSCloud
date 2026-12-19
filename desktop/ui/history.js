const historyList = document.getElementById("history");
const accountName = document.getElementById("history-account-name");
const accountId = new URLSearchParams(location.search).get("account") || "";

let locale = "pt";
let messages = {};

function t(key) {
  return messages[key] || key;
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

function actionLabel(action) {
  if (action === "download") return t("syncDownload");
  if (action === "upload") return t("syncUpload");
  if (action === "delete") return t("syncDelete");
  if (action === "conflict") return t("syncConflict");
  return action;
}

function renderHistory(items) {
  historyList.innerHTML = "";
  const rows = items.filter((item) => item.accountId === accountId);
  if (!rows.length) {
    const empty = document.createElement("li");
    empty.textContent = t("historyEmpty");
    historyList.append(empty);
    return;
  }
  for (const item of rows) {
    const row = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = `${actionLabel(item.action)} · ${item.path}`;
    const meta = document.createElement("div");
    meta.className = "meta";
    const when = new Date(item.at);
    meta.textContent = Number.isNaN(when.getTime()) ? item.at : when.toLocaleString(locale === "pt" ? "pt-PT" : locale);
    row.append(title, meta);
    historyList.append(row);
  }
}

async function boot() {
  applyLocale(await window.tscloud.locale());
  const data = await window.tscloud.list();
  const account = data.accounts.find((item) => item.id === accountId);
  accountName.textContent = account ? account.name || account.username : "";
  renderHistory(accountId ? await window.tscloud.history(accountId) : []);
}

window.tscloud.onHistory((items) => {
  renderHistory(items);
});
window.tscloud.onLocale(() => {
  void boot();
});
document.getElementById("win-close").onclick = () => window.close();

boot().catch(() => {
  historyList.textContent = t("loadFailed");
});
