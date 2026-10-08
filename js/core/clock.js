// Simulated date and time, for trying time-based features on another day
// (the dashboard's next class, the Progress page's current week…).
//
// It moves the whole app's idea of "now" (lib/dates.js `now()`), keeps
// ticking from the chosen moment, and lasts until Temporal restarts (reloads
// keep it). Set it in Settings → Developer. To remove the feature, delete this
// file, its section in views/settings-sections.js and the calls in app.js and
// ui/shell.js.

import {
  formatDate, now, nowMinutes, setClockOffset, toISODate,
} from '../lib/dates.js';
import { fmtMinutes } from './format.js';

const STORAGE_KEY = 'termwise:simulated-clock-offset';
const listeners = new Set();
let offsetMs = 0;

function apply(ms) {
  offsetMs = ms;
  setClockOffset(ms);
  try {
    if (ms) sessionStorage.setItem(STORAGE_KEY, String(ms));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Without sessionStorage the simulation just doesn't survive a reload.
  }
  listeners.forEach((listener) => listener());
}

export function initClock() {
  let stored = 0;
  try {
    stored = Number(sessionStorage.getItem(STORAGE_KEY)) || 0;
  } catch {
    stored = 0;
  }
  offsetMs = stored;
  setClockOffset(stored);
}

export function isSimulated() {
  return offsetMs !== 0;
}

/** Makes "now" the given Date, from which the clock keeps running. */
export function simulateTime(date) {
  apply(date.getTime() - Date.now());
}

export function useRealTime() {
  apply(0);
}

export function onClockChange(listener) {
  listeners.add(listener);
}

/** "Tue 6 Oct 2026, 09:00", following the 12/24-hour clock setting. */
export function describeMoment(date) {
  const iso = toISODate(date);
  const day = `${formatDate(iso, { weekday: 'short' })} ${formatDate(iso, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  return `${day}, ${fmtMinutes(nowMinutes(date))}`;
}
