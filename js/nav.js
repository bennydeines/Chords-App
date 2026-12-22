import { settings } from './store.js';

export function go(path, { replace = false, from } = {}) {
  const state = { from: from ?? (history.state?.from || undefined) };
  history[replace ? 'replaceState' : 'pushState'](state, '', '#' + path);
  dispatchEvent(new Event('route'));
}

const dark = matchMedia('(prefers-color-scheme: dark)');
export function applyTheme() {
  const t = settings.theme === 'auto' ? (dark.matches ? 'dark' : 'light') : settings.theme;
  document.documentElement.dataset.theme = t;
  document.documentElement.dataset.color = settings.color;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#141413' : '#ffffff');
}
dark.addEventListener('change', applyTheme);
