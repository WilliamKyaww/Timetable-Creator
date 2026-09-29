// Per-device view preferences (selected calendar mode, filters…). These are
// deliberately kept out of the main data so they are not exported or synced.

import { loadUiPrefs, saveUiPrefs } from './storage.js';

const prefs = loadUiPrefs();

export function getPref(key, fallback) {
  return key in prefs ? prefs[key] : fallback;
}

export function setPref(key, value) {
  prefs[key] = value;
  saveUiPrefs(prefs);
}
