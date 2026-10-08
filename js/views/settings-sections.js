// Settings sections for profiles and term dates (both apply per profile), and
// developer tools.

import {
  describeMoment, isSimulated, simulateTime, useRealTime,
} from '../core/clock.js';
import { getData, getState } from '../core/store.js';
import {
  addDays, formatDate, now, startOfWeek, toISODate, todayISO,
} from '../lib/dates.js';
import { html } from '../lib/html.js';
import { pluralise } from '../lib/utils.js';
import { teachingWeek } from '../lib/weeks.js';
import { openProfileForm, profileAvatar } from '../components/profile-switcher.js';
import { deleteProfile, switchProfile } from '../models/profiles.js';
import { isClass } from '../models/events.js';
import { exportProfile } from '../models/settings.js';
import { createTerm, deleteTerm, getTerm, getTerms, updateTerm } from '../models/terms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

// Profiles -------------------------------------------------------------------

export function renderProfilesSection() {
  const { profiles, activeProfileId } = getState();
  const { workspaces } = getData();
  return html`
    <section class="card settings-section" id="settings-profiles" aria-labelledby="set-profiles">
      <div class="card__header">
        <h2 class="card__title" id="set-profiles">${icon('user')}Profiles</h2>
        <span class="card__subtitle">Separate timetables, tasks and notes — e.g. yours and a friend's</span>
      </div>
      <div class="card__body">
        <ul role="list" class="profile-list">
          ${profiles.map((profile) => {
            const workspace = workspaces[profile.id];
            const classes = workspace.events.filter((event) => isClass(event, workspace)).length;
            const isActive = profile.id === activeProfileId;
            return html`
              <li class="profile-row ${isActive ? 'is-active' : ''}">
                ${profileAvatar(profile, { size: 'lg' })}
                <div class="profile-row__text">
                  <strong>${profile.name}${isActive && html` <span class="badge badge--accent">Active</span>`}</strong>
                  <small>${pluralise(classes, 'class', 'classes')} · ${pluralise(workspace.tasks.length, 'task')} · ${pluralise(workspace.modules.length, 'module')}</small>
                </div>
                <div class="profile-row__actions">
                  ${!isActive && html`<button type="button" class="btn btn--sm btn--secondary" data-profile-switch="${profile.id}">Switch to</button>`}
                  <button type="button" class="icon-btn icon-btn--sm" data-profile-edit="${profile.id}" aria-label="Edit ${profile.name}" title="Rename or recolour">${icon('edit')}</button>
                  <button type="button" class="icon-btn icon-btn--sm" data-profile-export="${profile.id}" aria-label="Export ${profile.name}" title="Export this profile (to share or back up)">${icon('download')}</button>
                  ${profiles.length > 1 && html`<button type="button" class="icon-btn icon-btn--sm" data-profile-delete="${profile.id}" aria-label="Delete ${profile.name}" title="Delete profile">${icon('trash')}</button>`}
                </div>
              </li>`;
          })}
        </ul>
        <div class="settings-inline-actions">
          <button type="button" class="btn btn--sm btn--secondary" data-profile-add>${icon('plus')}Add profile</button>
          <p class="muted-text">To bring in a friend's timetable, ask them to export their profile, then use <strong>Import</strong> below and choose “Add as new profile”.</p>
        </div>
      </div>
    </section>`;
}

async function removeProfile(id) {
  const profile = getState().profiles.find((item) => item.id === id);
  if (!profile) return;
  const confirmed = await confirmDialog({
    title: `Delete ${profile.name}?`,
    message: `Every class, task, module and note in ${profile.name}'s profile will be permanently deleted. Export it first if you might need it.`,
    confirmLabel: 'Delete profile',
    requireText: profile.name,
  });
  if (!confirmed) return;
  deleteProfile(id);
  toast(`Profile “${profile.name}” deleted`);
}

/** Returns true when the click was handled. */
export function handleProfileClick(event) {
  const target = event.target;
  const switchButton = target.closest('[data-profile-switch]');
  if (switchButton) {
    switchProfile(switchButton.dataset.profileSwitch);
    toast(`Switched to ${getState().profiles.find((p) => p.id === switchButton.dataset.profileSwitch)?.name}`, { type: 'info', duration: 2400 });
    return true;
  }
  const edit = target.closest('[data-profile-edit]');
  if (edit) {
    openProfileForm({ profile: getState().profiles.find((p) => p.id === edit.dataset.profileEdit) });
    return true;
  }
  const exportButton = target.closest('[data-profile-export]');
  if (exportButton) {
    exportProfile(exportButton.dataset.profileExport);
    toast('Profile exported');
    return true;
  }
  const del = target.closest('[data-profile-delete]');
  if (del) {
    removeProfile(del.dataset.profileDelete);
    return true;
  }
  if (target.closest('[data-profile-add]')) {
    openProfileForm();
    return true;
  }
  return false;
}

// Term dates -----------------------------------------------------------------

function termSummary(term) {
  const today = todayISO();
  const week = teachingWeek(term, today);
  const parts = [`Week 1 starts ${formatDate(term.startDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`];
  if (week) parts.push(`this is Week ${week}`);
  else if (today < term.startDate) parts.push('not started yet');
  else if (term.endDate && today > term.endDate) parts.push('finished');
  else parts.push('currently on a break');
  return parts.join(' · ');
}

function renderTerm(term) {
  const gap = term.breaks[0] || { startDate: '', endDate: '' };
  return html`
    <li class="term-card">
      <div class="term-card__grid">
        <div class="field">
          <label class="field__label" for="term-name-${term.id}">Name</label>
          <input class="input input--sm" id="term-name-${term.id}" value="${term.name}" data-term-field="name" data-term-id="${term.id}" autocomplete="off">
        </div>
        <div class="field">
          <label class="field__label" for="term-start-${term.id}">Week 1 starts</label>
          <input class="input input--sm" type="date" id="term-start-${term.id}" value="${term.startDate}" data-term-field="startDate" data-term-id="${term.id}">
        </div>
        <div class="field">
          <label class="field__label" for="term-end-${term.id}">Last day <span class="optional">(optional)</span></label>
          <input class="input input--sm" type="date" id="term-end-${term.id}" value="${term.endDate || ''}" data-term-field="endDate" data-term-id="${term.id}">
        </div>
        <div class="field">
          <label class="field__label" for="term-break-start-${term.id}">Break starts</label>
          <input class="input input--sm" type="date" id="term-break-start-${term.id}" value="${gap.startDate}" data-term-break="startDate" data-term-id="${term.id}">
        </div>
        <div class="field">
          <label class="field__label" for="term-break-end-${term.id}">Break ends</label>
          <input class="input input--sm" type="date" id="term-break-end-${term.id}" value="${gap.endDate}" data-term-break="endDate" data-term-id="${term.id}">
        </div>
      </div>
      <div class="term-card__footer">
        <p class="muted-text">${termSummary(term)}</p>
        <button type="button" class="btn btn--sm btn--danger-ghost" data-term-delete="${term.id}">${icon('trash')}Delete term</button>
      </div>
    </li>`;
}

export function renderTermsSection() {
  const terms = getTerms();
  const profile = getState().profiles.find((p) => p.id === getState().activeProfileId);
  return html`
    <section class="card settings-section" id="settings-terms" aria-labelledby="set-terms">
      <div class="card__header">
        <h2 class="card__title" id="set-terms">${icon('calendar')}Term dates</h2>
        <span class="card__subtitle">For ${profile.name} · used for teaching-week numbers</span>
      </div>
      <div class="card__body">
        <p class="muted-text settings-terms__intro">
          Classes can run in specific teaching weeks, like “Weeks 1-6, 8-11, 13”. Weeks during a break
          (e.g. the Christmas vacation) aren't counted, so the first week back continues the numbering.
        </p>
        ${terms.length > 0 && html`<ul role="list" class="term-list">${terms.map(renderTerm)}</ul>`}
        <button type="button" class="btn btn--sm btn--secondary" data-term-add>${icon('plus')}Add term</button>
      </div>
    </section>`;
}

/** Returns true when the change was handled. */
export function handleTermChange(target) {
  const id = target.dataset.termId;
  if (!id) return false;
  const term = getTerm(id);
  if (!term) return true;
  if (target.dataset.termField) {
    const field = target.dataset.termField;
    const value = target.value.trim();
    if (field === 'startDate' && !value) {
      toast('A term needs a Week 1 start date.', { type: 'error' });
      target.value = term.startDate;
      return true;
    }
    updateTerm(id, { [field]: value || null });
    return true;
  }
  if (target.dataset.termBreak) {
    const card = target.closest('.term-card');
    const startDate = card.querySelector('[data-term-break="startDate"]').value;
    const endDate = card.querySelector('[data-term-break="endDate"]').value;
    if (!startDate && !endDate) updateTerm(id, { breaks: [] });
    else if (startDate && endDate) {
      if (endDate < startDate) toast('The break must end after it starts.', { type: 'error' });
      else updateTerm(id, { breaks: [{ startDate, endDate }] });
    }
    return true;
  }
  return false;
}

// Developer tools ----------------------------------------------------------------

const pad2 = (value) => String(value).padStart(2, '0');

export function renderDeveloperSection() {
  const current = now();
  const value = `${toISODate(current)}T${pad2(current.getHours())}:${pad2(current.getMinutes())}`;
  return html`
    <section class="card settings-section" id="settings-developer" aria-labelledby="set-developer">
      <div class="card__header">
        <h2 class="card__title" id="set-developer">${icon('clock')}Developer</h2>
        <span class="card__subtitle">For testing</span>
      </div>
      <div class="card__body">
        <div class="setting-row">
          <div class="setting-row__text">
            <label class="setting-row__label" for="set-sim-time">Simulate date & time</label>
            <p class="setting-row__description">Try time-based features, like the dashboard’s next class or the current teaching week, on another day.
              The clock keeps running from the time you set, until you choose real time or restart Temporal.</p>
            ${isSimulated() && html`<p class="settings-sim__status">${icon('clock')}Temporal thinks it’s ${describeMoment(current)}.</p>`}
          </div>
          <div class="setting-row__control settings-sim__controls">
            <input type="datetime-local" class="input input--sm" id="set-sim-time" value="${value}">
            <button type="button" class="btn btn--secondary btn--sm" data-sim-apply>Simulate</button>
            ${isSimulated() && html`<button type="button" class="btn btn--ghost btn--sm" data-sim-reset>Use real time</button>`}
          </div>
        </div>
      </div>
    </section>`;
}

/** Returns true when the click was handled. */
export function handleDeveloperClick(event) {
  if (event.target.closest('[data-sim-apply]')) {
    const input = event.target.closest('.settings-section').querySelector('#set-sim-time');
    const date = new Date(input.value);
    if (!input.value || Number.isNaN(date.getTime())) {
      toast('Choose a date and time to simulate.', { type: 'error' });
    } else {
      simulateTime(date);
      toast(`Simulating ${describeMoment(date)}`);
    }
    return true;
  }
  if (event.target.closest('[data-sim-reset]')) {
    useRealTime();
    toast('Back to real time');
    return true;
  }
  return false;
}

/** Returns true when the click was handled. */
export async function handleTermClick(event) {
  if (event.target.closest('[data-term-add]')) {
    const terms = getTerms();
    const last = terms[terms.length - 1];
    const startDate = last?.endDate ? startOfWeek(addDays(last.endDate, 7), 1) : startOfWeek(todayISO(), 1);
    createTerm({ name: `Semester ${terms.length + 1}`, startDate });
    toast('Term added — set its dates below');
    return true;
  }
  const del = event.target.closest('[data-term-delete]');
  if (del) {
    const term = getTerm(del.dataset.termDelete);
    const confirmed = await confirmDialog({
      title: `Delete ${term.name}?`,
      message: 'Classes limited to this term’s weeks will go back to repeating every week.',
      confirmLabel: 'Delete term',
    });
    if (confirmed) {
      deleteTerm(term.id);
      toast('Term deleted');
    }
    return true;
  }
  return false;
}
