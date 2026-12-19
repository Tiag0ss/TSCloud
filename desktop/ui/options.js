const notifications = document.getElementById("notifications");

function applyLocale(info) {
  const locale = info.locale;
  const messages = info.messages;
  document.documentElement.lang = locale === "pt" ? "pt-PT" : locale;
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = messages[node.getAttribute("data-i18n")] || node.getAttribute("data-i18n");
  }
  for (const node of document.querySelectorAll("[data-i18n-label]")) {
    const label = messages[node.getAttribute("data-i18n-label")] || node.getAttribute("data-i18n-label");
    node.setAttribute("aria-label", label);
    node.title = label;
  }
  notifications.checked = info.notifications !== false;
}

async function boot() {
  applyLocale(await window.tscloud.locale());
}

notifications.addEventListener("change", async () => {
  const result = await window.tscloud.setNotifications(notifications.checked);
  notifications.checked = result.notifications;
});
window.tscloud.onLocale(() => {
  void boot();
});
window.tscloud.onNotifications((enabled) => {
  notifications.checked = enabled;
});
document.getElementById("win-close").onclick = () => window.close();

boot().catch(() => {
  notifications.disabled = true;
});
