// Persistence layer. This is the only module that touches localStorage, so a
// future backend or sync service can replace it without changes elsewhere.

import { APP_ID, SCHEMA_VERSION } from './schema.js';

const DATA_KEY = `${APP_ID}:data`;
const UI_KEY = `${APP_ID}:ui`;

// Falls back to an in-memory store if localStorage is blocked (e.g. some
// private browsing modes), so the app still runs for the session.
const backend = (() => {
  try {
    const probe = `${APP_ID}:probe`;
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return { store: window.localStorage, persistent: true };
  } catch {
    const memory = new Map();
    return {
      store: {
        getItem: (key) => (memory.has(key) ? memory.get(key) : null),
        setItem: (key, value) => memory.set(key, String(value)),
        removeItem: (key) => memory.delete(key),
      },
      persistent: false,
    };
  }
})();

export const isPersistent = backend.persistent;

function readJson(key) {
  const text = backend.store.getItem(key);
  if (text == null) return { value: null };
  try {
    return { value: JSON.parse(text) };
  } catch (error) {
    return { value: null, error };
  }
}

function writeJson(key, value) {
  try {
    backend.store.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (error) {
    const quota = error && (error.name === 'QuotaExceededError' || error.code === 22);
    return {
      ok: false,
      error: quota ? 'Browser storage is full. Export a backup and remove old data.' : 'Could not save your data.',
    };
  }
}

/** Returns the stored raw state (unvalidated), or null when nothing is stored. */
export function loadData() {
  const { value, error } = readJson(DATA_KEY);
  if (error) {
    // Keep the unreadable payload so it is not lost by the next save.
    backend.store.setItem(`${DATA_KEY}:corrupt-${Date.now()}`, backend.store.getItem(DATA_KEY));
  }
  return { data: value, corrupted: Boolean(error) };
}

export function saveData(state) {
  return writeJson(DATA_KEY, state);
}

export function clearData() {
  backend.store.removeItem(DATA_KEY);
}

export function loadUiPrefs() {
  return readJson(UI_KEY).value || {};
}

export function saveUiPrefs(prefs) {
  writeJson(UI_KEY, prefs);
}

/**
 * The theme preference is mirrored under its own small key so the inline
 * script in index.html can apply it before first paint (no light flash).
 */
export function saveThemeHint(theme) {
  try {
    backend.store.setItem(`${APP_ID}:theme`, theme);
  } catch {
    // Non-essential.
  }
}

export function serialiseBackup(state) {
  return JSON.stringify({
    app: APP_ID,
    version: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: state,
  }, null, 2);
}

export function storageUsageBytes() {
  const text = backend.store.getItem(DATA_KEY) || '';
  return new Blob([text]).size;
}

/** Calls `callback` when another browser tab changes the stored data. */
export function onExternalChange(callback) {
  window.addEventListener('storage', (event) => {
    if (event.key === DATA_KEY) callback();
  });
}
