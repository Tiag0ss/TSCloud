(function () {
  try {
    var themeMode = localStorage.getItem('themeMode');
    var themePalette = localStorage.getItem('themePalette');
    var colorVisionMode = localStorage.getItem('colorVisionMode');
    var resolved = themeMode === 'dark' ? 'dark' : themeMode === 'light' ? 'light'
      : (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var root = document.documentElement;
    root.classList.toggle('dark', resolved === 'dark');
    root.classList.toggle('light', resolved === 'light');
    if (themeMode === 'system' || themeMode === 'light' || themeMode === 'dark') {
      root.setAttribute('data-theme-mode', themeMode);
    } else {
      root.setAttribute('data-theme-mode', 'system');
    }
    if (themePalette === 'synapse' || themePalette === 'catppuccin' || themePalette === 'ocean' || themePalette === 'forest' || themePalette === 'ledger' || themePalette === 'ember') {
      root.setAttribute('data-theme-palette', themePalette);
    } else {
      root.setAttribute('data-theme-palette', 'synapse');
    }
    if (colorVisionMode === 'deuteranopia' || colorVisionMode === 'protanopia' || colorVisionMode === 'tritanopia') {
      root.setAttribute('data-color-vision', colorVisionMode);
    }
  } catch (e) {}
})();
