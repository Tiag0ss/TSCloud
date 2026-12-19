const list = document.getElementById("protected-list");
const accountName = document.getElementById("account-name");
const status = document.getElementById("status");
const accountId = new URLSearchParams(location.search).get("account") || "";

let locale = "pt";
let messages = {};
let asking = "";
let renderSeq = 0;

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
}

function accessLabel(folder) {
  if (folder.access === "always" && folder.unlocked) return t("protectedAlwaysOn");
  if (folder.access === "session" && folder.unlocked) return t("protectedSessionOn");
  return t("protectedLocked");
}

function accessForm(folder) {
  const form = document.createElement("form");
  form.className = "access-form";
  const password = document.createElement("input");
  password.type = "password";
  password.autocomplete = "off";
  password.required = true;
  password.placeholder = t("folderPassword");
  password.setAttribute("aria-label", t("folderPassword"));
  const always = document.createElement("label");
  always.className = "choice";
  const alwaysInput = document.createElement("input");
  alwaysInput.type = "radio";
  alwaysInput.name = "access";
  alwaysInput.value = "always";
  always.append(alwaysInput, document.createTextNode(t("protectedAlways")));
  const session = document.createElement("label");
  session.className = "choice";
  const sessionInput = document.createElement("input");
  sessionInput.type = "radio";
  sessionInput.name = "access";
  sessionInput.value = "session";
  sessionInput.checked = true;
  session.append(sessionInput, document.createTextNode(t("protectedSession")));
  const actions = document.createElement("div");
  actions.className = "row";
  const confirm = document.createElement("button");
  confirm.type = "submit";
  confirm.textContent = t("protectedConfirm");
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "quiet";
  cancel.textContent = t("cancel");
  cancel.onclick = () => {
    asking = "";
    void render();
  };
  actions.append(confirm, cancel);
  form.append(password, always, session, actions);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    show("");
    const result = await window.tscloud.grantProtected({
      id: accountId,
      folderId: folder.id,
      password: password.value,
      persist: alwaysInput.checked,
    });
    password.value = "";
    if (result.error) {
      show(t(result.error));
      return;
    }
    asking = "";
    await render();
  });
  queueMicrotask(() => password.focus());
  return form;
}

async function dropFolder(folderId) {
  show("");
  const result = await window.tscloud.dropProtected({ id: accountId, folderId });
  if (result.error) {
    show(t(result.error));
    return;
  }
  asking = "";
  await render();
}

async function render() {
  const seq = ++renderSeq;
  const result = await window.tscloud.protectedFolders(accountId);
  if (seq !== renderSeq) return;
  list.innerHTML = "";
  if (result.error) {
    show(t(result.error));
    return;
  }
  if (!result.folders.length) {
    const empty = document.createElement("li");
    empty.textContent = t("protectedEmpty");
    list.append(empty);
    return;
  }
  const seen = new Set();
  for (const folder of result.folders) {
    if (seen.has(folder.id)) continue;
    seen.add(folder.id);
    const row = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = folder.path;
    const state = document.createElement("div");
    state.className = "meta";
    state.textContent = accessLabel(folder);
    row.append(title, state);
    if (asking === folder.id) {
      row.append(accessForm(folder));
    } else {
      const actions = document.createElement("div");
      actions.className = "row";
      if (folder.access === "always" && folder.unlocked) {
        const stop = document.createElement("button");
        stop.type = "button";
        stop.className = "quiet";
        stop.textContent = t("protectedStopAlways");
        stop.onclick = () => dropFolder(folder.id);
        actions.append(stop);
      } else if (folder.access === "session" && folder.unlocked) {
        const revoke = document.createElement("button");
        revoke.type = "button";
        revoke.className = "quiet";
        revoke.textContent = t("protectedRevoke");
        revoke.onclick = () => dropFolder(folder.id);
        actions.append(revoke);
      } else {
        const ask = document.createElement("button");
        ask.type = "button";
        ask.textContent = t("protectedAsk");
        ask.onclick = () => {
          asking = folder.id;
          show("");
          void render();
        };
        actions.append(ask);
      }
      row.append(actions);
    }
    list.append(row);
  }
}

async function boot() {
  applyLocale(await window.tscloud.locale());
  const data = await window.tscloud.list();
  const account = data.accounts.find((item) => item.id === accountId);
  accountName.textContent = account ? account.name || account.username : "";
  await render();
}

window.tscloud.onProtected(() => {
  void render();
});
window.tscloud.onLocale(() => {
  void boot();
});
document.getElementById("win-close").onclick = () => window.close();

boot().catch(() => show(t("loadFailed")));
