import { createDefaultState, normaliseSettings } from '../core/schema.js';
import { getData, getState, replaceState, setState } from '../core/store.js';
import { serialiseBackup } from '../core/storage.js';
import { todayISO } from '../lib/dates.js';
import { downloadFile } from '../lib/utils.js';
import { profileBackup } from './profiles.js';

export function getSettings() {
  return getState().settings;
}

export function updateSettings(changes) {
  setState((state) => ({ settings: normaliseSettings({ ...state.settings, ...changes }) }), {
    collection: 'settings',
    type: 'update',
  });
}

/** Downloads every profile and the shared settings. */
export function exportBackup() {
  downloadFile(`termwise-backup-${todayISO()}.json`, serialiseBackup(getData()));
}

/** Downloads a single profile, e.g. to share a timetable with a friend. */
export function exportProfile(profileId) {
  const profile = getState().profiles.find((item) => item.id === profileId);
  const slug = (profile?.name || 'profile').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'profile';
  downloadFile(`termwise-${slug}-${todayISO()}.json`, serialiseBackup(profileBackup(profileId)));
}

/** Replaces all data with an already validated state. */
export function importState(state) {
  replaceState(state, { label: 'Imported backup' });
}

/** Removes every profile and all their data, but keeps preferences. */
export function clearAllData() {
  replaceState({ ...createDefaultState(), settings: getState().settings }, { label: 'Cleared all data' });
}
