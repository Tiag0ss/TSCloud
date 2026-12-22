const list = document.getElementById("accounts");
const status = document.getElementById("status");
const dialog = document.getElementById("form");
const form = document.getElementById("account-form");
const totpField = document.getElementById("totp-field");
let loginChallenge = "";
const language = document.getElementById("language");
const historyList = document.getElementById("history");
const historyDialog = document.getElementById("history-dialog");
const historyAccount = document.getElementById("history-account");
const optionsDialog = document.getElementById("options-dialog");
const notifications = document.getElementById("notifications");
let locale = "pt";
let messages = {};

function t(key) {
  return messages[key] || key;
}

function show(message) {
  status.textContent = message || "";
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
  void syncMaximizeButton();
  language.innerHTML = "";
  language.setAttribute("aria-label", t("language"));
  for (const code of info.locales) {
    const option = document.createElement("option");
    option.value = code;
    option.textContent = info.labels[code];
    language.append(option);
  }
  language.value = locale;
  notifications.checked = info.notifications !== false;
}

function closeMenus() {
  for (const menu of document.querySelectorAll(".dropdown")) menu.hidden = true;
}

async function syncMaximizeButton(maximized) {
  const button = document.getElementById("win-max");
  const isMax = maximized ?? await window.tscloud.maximized();
  const key = isMax ? "restore" : "maximize";
  button.dataset.i18nLabel = key;
  button.textContent = isMax ? "❐" : "□";
  const label = t(key);
  button.setAttribute("aria-label", label);
  button.title = label;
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
  if (!items.length) {
    const empty = document.createElement("li");
    empty.textContent = t("historyEmpty");
    historyList.append(empty);
    return;
  }
  for (const item of items) {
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

async function render() {
  const data = await window.tscloud.list();
  list.innerHTML = "";
  if (!data.accounts.length) {
    const empty = document.createElement("li");
    empty.textContent = t("empty");
    list.append(empty);
    return;
  }
  for (const account of data.accounts) {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = account.name || account.username;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = `${account.username} · ${account.server} · ${account.mode === "folder" ? t("folderMode") : t("driveMode")} · ${account.folder}`;
    const state = document.createElement("div");
    state.className = "meta";
    state.textContent = account.running ? t("active") : t("stopped");
    const actions = document.createElement("div");
    actions.className = "row";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.textContent = account.running ? t("stop") : t("start");
    toggle.onclick = async () => {
      show("");
      const result = account.running ? await window.tscloud.stop(account.id) : await window.tscloud.start(account.id);
      if (result.error) show(t(result.error));
      await render();
    };
    const open = document.createElement("button");
    open.type = "button";
    open.textContent = t("openFolder");
    open.onclick = () => window.tscloud.openFolder(account.folder);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = t("remove");
    remove.onclick = async () => {
      await window.tscloud.remove(account.id);
      await render();
    };
    const historyButton = document.createElement("button");
    historyButton.type = "button";
    historyButton.textContent = t("menuHistory");
    historyButton.onclick = () => openHistory(account.id);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = t("edit");
    edit.onclick = () => openAccountDialog(account);
    const locked = document.createElement("button");
    locked.type = "button";
    locked.textContent = t("protectedFolders");
    locked.onclick = () => window.tscloud.openProtected(account.id);
    actions.append(toggle, open, historyButton, edit, locked, remove);
    item.append(title, meta, state, actions);
    list.append(item);
  }
}

async function openHistory(accountId) {
  const data = await window.tscloud.list();
  historyAccount.innerHTML = "";
  for (const account of data.accounts) {
    const option = document.createElement("option");
    option.value = account.id;
    option.textContent = account.name || account.username;
    historyAccount.append(option);
  }
  const selected = data.accounts.some((account) => account.id === accountId) ? accountId : data.accounts[0]?.id || "";
  historyAccount.value = selected;
  historyAccount.disabled = !selected;
  renderHistory(selected ? await window.tscloud.history(selected) : []);
  if (!historyDialog.open) historyDialog.showModal();
}

async function fillDefaultFolder() {
  if (form.folder.dataset.custom === "1") return;
  form.folder.value = await window.tscloud.defaultFolder(form.label.value.trim());
}

async function boot() {
  applyLocale(await window.tscloud.locale());
  await render();
}

for (const button of document.querySelectorAll(".menu-button")) {
  button.onclick = (event) => {
    event.stopPropagation();
    const menu = button.parentElement.querySelector(".dropdown");
    if (!menu) return;
    const open = menu.hidden;
    closeMenus();
    menu.hidden = !open;
  };
}
document.addEventListener("click", () => closeMenus());
document.getElementById("menu-add").onclick = () => {
  closeMenus();
  void openAccountDialog();
};
document.getElementById("menu-quit").onclick = () => window.tscloud.quit();
historyAccount.addEventListener("change", async () => {
  renderHistory(historyAccount.value ? await window.tscloud.history(historyAccount.value) : []);
});
document.getElementById("menu-options").onclick = () => {
  closeMenus();
  optionsDialog.showModal();
};
document.getElementById("history-close").onclick = () => historyDialog.close();
document.getElementById("options-close").onclick = () => optionsDialog.close();
language.addEventListener("change", async () => {
  applyLocale(await window.tscloud.setLocale(language.value));
  await render();
  if (historyDialog.open) await openHistory(historyAccount.value);
});
notifications.addEventListener("change", async () => {
  const result = await window.tscloud.setNotifications(notifications.checked);
  notifications.checked = result.notifications;
});
window.tscloud.onHistory((items) => {
  if (!historyDialog.open || !historyAccount.value) return;
  renderHistory(items.filter((item) => item.accountId === historyAccount.value));
});
window.tscloud.onHistoryOpen((accountId) => {
  void openHistory(accountId);
});
window.tscloud.onOptionsOpen(() => {
  if (!optionsDialog.open) optionsDialog.showModal();
});
window.tscloud.onAccountsChanged(() => {
  void render();
});
window.tscloud.onNotifications((enabled) => {
  notifications.checked = enabled;
});
document.getElementById("win-min").onclick = () => window.tscloud.minimize();
document.getElementById("win-max").onclick = async () => {
  await syncMaximizeButton(await window.tscloud.toggleMaximize());
};
document.getElementById("win-close").onclick = () => window.tscloud.close();
document.querySelector(".menubar").addEventListener("dblclick", async (event) => {
  if (event.target.closest("button, .dropdown, select")) return;
  await syncMaximizeButton(await window.tscloud.toggleMaximize());
});
window.tscloud.onMaximized((value) => {
  void syncMaximizeButton(value);
});

async function openAccountDialog(account) {
  const title = document.getElementById("account-form-title");
  const keep = document.getElementById("password-keep");
  form.reset();
  form.password.value = "";
  form.totp.value = "";
  loginChallenge = "";
  totpField.hidden = true;
  form.totp.required = false;
  show("");
  if (account) {
    form.dataset.editId = account.id;
    title.dataset.i18n = "editAccount";
    title.textContent = t("editAccount");
    form.label.value = account.name || "";
    form.server.value = account.server || "";
    form.username.value = account.username || "";
    form.folder.value = account.folder || "";
    form.folder.dataset.custom = "1";
    form.mode.value = account.mode === "folder" ? "folder" : "drive";
    form.password.required = false;
    keep.hidden = false;
  } else {
    delete form.dataset.editId;
    title.dataset.i18n = "newAccount";
    title.textContent = t("newAccount");
    form.server.value = "http://127.0.0.1:43127";
    form.folder.dataset.custom = "";
    form.password.required = true;
    keep.hidden = true;
    await fillDefaultFolder();
  }
  dialog.showModal();
}
document.getElementById("cancel").onclick = () => {
  loginChallenge = "";
  dialog.close();
};
form.label.addEventListener("input", () => {
  void fillDefaultFolder();
});
form.folder.addEventListener("input", () => {
  form.folder.dataset.custom = form.folder.value.trim() ? "1" : "";
});
document.getElementById("pick").onclick = async () => {
  const folder = await window.tscloud.chooseFolder();
  if (!folder) return;
  form.folder.value = folder;
  form.folder.dataset.custom = "1";
};

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  show("");
  const payload = {
    name: form.label.value.trim(),
    server: form.server.value.trim(),
    username: form.username.value.trim(),
    password: form.password.value,
    totp: form.totp.value.trim(),
    challenge: loginChallenge,
    folder: form.folder.value.trim(),
    mode: form.mode.value,
  };
  const result = form.dataset.editId
    ? await window.tscloud.update({ ...payload, id: form.dataset.editId })
    : await window.tscloud.add(payload);
  if (result.error === "totp_required" && result.challenge) {
    loginChallenge = result.challenge;
    totpField.hidden = false;
    form.totp.required = true;
    form.totp.focus();
    show(t("totp_required"));
    return;
  }
  if (result.error) {
    show(t(result.error));
    return;
  }
  form.password.value = "";
  dialog.close();
  await render();
});

boot().catch(() => show(t("loadFailed")));
