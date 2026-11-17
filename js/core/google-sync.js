// Keeps the "Temporal" calendar in the user's Google account up to date.
//
// The desktop shell signs in and talks to Google (electron/google/). This
// module decides what to send and when: a few seconds after any change, at
// start-up, when the connection comes back and when "Sync now" is pressed.
// Without the desktop shell (e.g. in tests) it does nothing.

import { formatDateTimeStamp, toISODate } from '../lib/dates.js';
import { pluralise } from '../lib/utils.js';
import { googleCalendarItems } from '../models/google-calendar.js';
import { fmtTime } from './format.js';
import { getData, subscribe } from './store.js';

const bridge = (typeof window !== 'undefined' && window.temporalDesktop?.google) || null;
const CHANGE_DELAY_MS = 3000;
const RETRY_DELAY_MS = 2 * 60 * 1000;

let status = null;
const listeners = new Set();
let timer = null;
let running = false;
let rerun = false;
// What Google last accepted, so changes that don't affect it (notes, the
// planner, study progress…) don't call Google at all.
let lastSent = '';

export const googleSyncSupported = Boolean(bridge);

/** The connection status from the desktop shell, or null before it's known (or without it). */
export function googleStatus() {
  return status;
}

export function onGoogleStatus(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function syncedWhen(stamp) {
  const at = new Date(stamp);
  // Real time, not the simulated clock: this is when the sync really happened.
  const minutes = Math.floor((Date.now() - at.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${pluralise(minutes, 'minute')} ago`;
  const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  if (toISODate(at) === toISODate(new Date())) return `at ${fmtTime(time)}`;
  return `on ${formatDateTimeStamp(stamp)}`;
}

/**
 * The sync status in a few words, with a tone for styling (ok, busy, warn,
 * off), e.g. "Up to date · 48 items · synced 2 minutes ago".
 */
export function describeGoogleSync(current = status) {
  if (!current) return { label: 'Checking…', tone: 'off' };
  if (current.state === 'connecting') return { label: 'Waiting for you to sign in', tone: 'busy' };
  if (current.state === 'reconnect') return { label: 'Sign in again to keep syncing', tone: 'warn' };
  if (current.state !== 'connected') return { label: 'Not connected', tone: 'off' };
  if (current.syncing) return { label: 'Syncing…', tone: 'busy' };
  if (!current.lastSync) return { label: 'Getting ready to sync…', tone: 'busy' };
  const when = syncedWhen(current.lastSync.at);
  if (current.error) return { label: `Last synced ${when}`, tone: 'warn' };
  return { label: `Up to date · ${pluralise(current.lastSync.total, 'item')} · synced ${when}`, tone: 'ok' };
}

function setStatus(next) {
  const wasConnected = status?.state === 'connected';
  status = next;
  listeners.forEach((listener) => listener(status));
  // Just connected (or reconnected): fill the calendar straight away.
  if (!wasConnected && status.state === 'connected') {
    lastSent = '';
    scheduleSync(300);
  }
}

/** The profile that goes to Google: the chosen one, or the active one if it was deleted. */
export function syncedProfileId(data = getData()) {
  const chosen = status?.profileId;
  return chosen && data.workspaces[chosen] ? chosen : data.activeProfileId;
}

function buildPayload() {
  const data = getData();
  const profileId = syncedProfileId(data);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const state = { ...data.workspaces[profileId], settings: data.settings };
  return {
    profileId,
    timeZone,
    items: googleCalendarItems(state, {
      includeClasses: status.includeClasses,
      includeTasks: status.includeTasks,
      timeZone,
    }),
  };
}

function scheduleSync(delay = CHANGE_DELAY_MS) {
  if (!bridge || status?.state !== 'connected') return;
  clearTimeout(timer);
  timer = setTimeout(() => syncGoogleCalendar(), delay);
}

/**
 * Sends the synced profile to Google if it changed since the last sync, or
 * always when `force` is set. Resolves to the shell's result, or null when
 * nothing was sent.
 */
export async function syncGoogleCalendar({ force = false } = {}) {
  clearTimeout(timer);
  timer = null;
  if (!bridge || status?.state !== 'connected') return null;
  if (running) {
    rerun = true;
    return null;
  }
  const payload = buildPayload();
  const fingerprint = JSON.stringify(payload);
  if (!force && fingerprint === lastSent) return null;

  running = true;
  try {
    const result = await bridge.sync(payload);
    // Items Google rejected are retried on the next change.
    if (result.ok && !result.failed) lastSent = fingerprint;
    if (!result.ok && result.kind === 'network') timer = setTimeout(() => syncGoogleCalendar(), RETRY_DELAY_MS);
    return result;
  } finally {
    running = false;
    if (rerun) {
      rerun = false;
      scheduleSync(500);
    }
  }
}

// Actions for Settings → Google Calendar ---------------------------------------------

export function connectGoogle() {
  return bridge.connect({ profileId: getData().activeProfileId });
}

export function cancelGoogleConnect() {
  return bridge.cancelConnect();
}

export function reopenGoogleSignIn() {
  return bridge.reopenSignIn();
}

export function disconnectGoogle({ deleteCalendar }) {
  clearTimeout(timer);
  lastSent = '';
  return bridge.disconnect({ deleteCalendar });
}

/** Changes what's synced ({ profileId, includeClasses, includeTasks }) and syncs again. */
export async function configureGoogleSync(changes) {
  const result = await bridge.configure(changes);
  status = { ...status, ...changes };
  scheduleSync(300);
  return result;
}

/** Saves the Google Cloud OAuth client ({ clientId, clientSecret }), or removes it with null. */
export function setGoogleClient(client) {
  return bridge.setClient(client);
}

export async function initGoogleSync() {
  if (!bridge) return;
  bridge.onStatus(setStatus);
  setStatus(await bridge.status());
  subscribe(() => scheduleSync());
  window.addEventListener('online', () => scheduleSync(1000));
}
