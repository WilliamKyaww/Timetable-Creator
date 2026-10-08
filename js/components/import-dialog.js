// Import confirmation: merge into the current profile, add the backup's
// profiles alongside existing data, or replace everything.

import { getData } from '../core/store.js';
import { html } from '../lib/html.js';
import { pluralise } from '../lib/utils.js';
import { activeProfile, addProfilesFrom, mergeIntoActiveProfile } from '../models/profiles.js';
import { importState } from '../models/settings.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

function hasAnyData() {
  return Object.values(getData().workspaces).some((workspace) => workspace.events.length
    || workspace.tasks.length || workspace.modules.length || workspace.notes.length);
}

function describeAdded(added) {
  const parts = [
    [added.events, 'event'], [added.tasks, 'task'], [added.boards, 'board'], [added.modules, 'module'], [added.notes, 'note'],
    [added.terms, 'term'],
  ].filter(([count]) => count > 0).map(([count, word]) => pluralise(count, word));
  return parts.length ? parts.join(', ') : '';
}

function describe(summary) {
  return `${pluralise(summary.events, 'event')}, ${pluralise(summary.tasks, 'task')}, ${pluralise(summary.modules, 'module')} and ${pluralise(summary.notes, 'note')}`;
}

/** @param {{ state: object, summary: object, dropped: number }} result A successful validateImport result. */
export function openImportDialog(result) {
  const { state, summary, dropped } = result;
  const names = state.profiles.map((profile) => profile.name).join(', ');
  const current = activeProfile();
  const importedName = state.profiles.find((profile) => profile.id === state.activeProfileId)?.name;
  // A file for the same person (e.g. more of your own timetable) merges by default.
  let defaultMode = 'add';
  if (!hasAnyData()) defaultMode = 'replace';
  else if (state.profiles.length === 1 && importedName?.toLowerCase() === current.name.toLowerCase()) defaultMode = 'merge';

  const modal = openModal({
    title: 'Import backup',
    size: 'md',
    form: true,
    body: html`
      <div class="stack">
        <p>This file contains ${pluralise(summary.profiles, 'profile')} (<strong>${names}</strong>) with ${describe(summary)}.
          ${dropped > 0 && html`${pluralise(dropped, 'invalid record')} will be skipped.`}</p>
        <fieldset class="import-choice">
          <legend class="sr-only">How to import</legend>
          <label class="import-option">
            <input type="radio" name="mode" value="merge" ${defaultMode === 'merge' ? 'checked' : ''}>
            <span>
              <strong>Merge into ${current.name}</strong>
              <small>Adds anything new from ${state.profiles.length === 1 ? 'the file' : `“${importedName}”`} to your current profile. Nothing you have is changed or removed.</small>
            </span>
          </label>
          <label class="import-option">
            <input type="radio" name="mode" value="add" ${defaultMode === 'add' ? 'checked' : ''}>
            <span>
              <strong>Add as new ${summary.profiles === 1 ? 'profile' : 'profiles'}</strong>
              <small>Keeps everything you have. Use this for a friend's timetable.</small>
            </span>
          </label>
          <label class="import-option">
            <input type="radio" name="mode" value="replace" ${defaultMode === 'replace' ? 'checked' : ''}>
            <span>
              <strong>Replace all my data</strong>
              <small>Deletes your current profiles and restores this backup, including its settings.</small>
            </span>
          </label>
        </fieldset>
      </div>`,
    footer: html`
      <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
      <button type="submit" class="btn btn--primary">Import</button>`,
  });

  modal.form.addEventListener('submit', (event) => {
    event.preventDefault();
    const mode = modal.form.querySelector('input[name="mode"]:checked')?.value;
    modal.close();
    if (mode === 'replace') {
      importState(state);
      toast('Backup restored');
    } else if (mode === 'merge') {
      const added = describeAdded(mergeIntoActiveProfile(state));
      toast(added ? `Added ${added} to ${current.name}` : `Nothing new — ${current.name} already has everything in this file`, { duration: 6000 });
    } else {
      const added = addProfilesFrom(state);
      toast(`Added ${added.map((profile) => profile.name).join(', ')} — now showing ${added[0].name}`);
    }
  });
  return modal;
}
