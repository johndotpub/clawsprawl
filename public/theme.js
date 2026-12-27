// Theme switcher. Base.astro loads this in <head>, before the first paint.
// Every theme's colors are already in the page: switching sets one attribute.
(() => {
  const KEY = 'clawsprawl:theme';
  const root = document.documentElement;
  const known = document.currentScript.dataset.themes.split(' ');
  const fallback = root.dataset.csTheme;

  const show = (id) => {
    root.dataset.csTheme = known.includes(id) ? id : fallback;
    const background = getComputedStyle(root).getPropertyValue('--color-terminal-bg');
    document.querySelector('meta[name="theme-color"]').content = background.trim();
    const select = document.getElementById('cs-theme-select');
    if (select) select.value = root.dataset.csTheme;
  };
  const showSaved = () => {
    let saved = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* Storage is blocked: use the server's theme. */
    }
    show(saved);
  };

  showSaved();
  document.addEventListener('DOMContentLoaded', showSaved);
  // Another tab switched the theme.
  addEventListener('storage', (event) => event.key === KEY && showSaved());
  document.addEventListener('change', ({ target }) => {
    if (target.id !== 'cs-theme-select') return;
    show(target.value);
    try {
      localStorage.setItem(KEY, target.value);
    } catch {
      /* Storage is blocked: the choice lasts until the next page load. */
    }
  });
})();
