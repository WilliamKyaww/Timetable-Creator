import { getState, subscribe } from '../core/store.js';
import { saveThemeHint } from '../core/storage.js';

const media = window.matchMedia('(prefers-color-scheme: dark)');
const THEME_COLOURS = { light: '#e8e8e4', dark: '#08080a' };

export function resolveTheme(setting) {
  if (setting === 'system') return media.matches ? 'dark' : 'light';
  return setting;
}

function applyTheme() {
  const setting = getState().settings.theme;
  const theme = resolveTheme(setting);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOURS[theme]);
  saveThemeHint(setting);
  // Lets the desktop app match its title bar (see electron/preload.cjs).
  window.termwiseDesktop?.setTheme(setting);
}

export function initTheme() {
  applyTheme();
  media.addEventListener('change', applyTheme);
  let lastSetting = getState().settings.theme;
  subscribe((state) => {
    if (state.settings.theme === lastSetting) return;
    lastSetting = state.settings.theme;
    applyTheme();
  });
}

export function currentTheme() {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}
