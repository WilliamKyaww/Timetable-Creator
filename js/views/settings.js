// Settings: appearance, profiles, term dates, timetable options, event types,
// task defaults and data.

import { fmtHour } from '../core/format.js';
import { EVENT_TYPE_GROUPS, TASK_PRIORITIES, TIME_INTERVAL_OPTIONS, validateImport } from '../core/schema.js';
import { getState } from '../core/store.js';
import { isPersistent, storageUsageBytes } from '../core/storage.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { pluralise, readFileAsText } from '../lib/utils.js';
import {
  countEventsOfType, createEventType, deleteEventType, updateEventType,
} from '../models/event-types.js';
import { loadSampleData } from '../models/sample-data.js';
import { clearAllData, exportBackup, updateSettings } from '../models/settings.js';
import { openImportDialog } from '../components/import-dialog.js';
import {
  handleDeveloperClick, handleProfileClick, handleTermChange, handleTermClick,
  renderDeveloperSection, renderProfilesSection, renderTermsSection,
} from './settings-sections.js';
import {
  handleGoogleChange, handleGoogleClick, refreshGoogleSection, renderGoogleSection,
} from './settings-google.js';
import { onGoogleStatus } from '../core/google-sync.js';
import { options } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { openShortcutsDialog } from '../ui/shortcuts.js';
import { toast } from '../ui/toast.js';

const HOURS = Array.from({ length: 25 }, (_, hour) => hour);
const DURATIONS = [30, 45, 60, 90, 120, 180];
const WEEK_STARTS = [
  { id: 1, label: 'Monday' },
  { id: 0, label: 'Sunday' },
  { id: 6, label: 'Saturday' },
];

let el = null;
let hourError = '';
let stopWatchingGoogle = null;

function segmented(name, items, selected, label) {
  return html`
    <div class="segmented" role="radiogroup" aria-label="${label}">
      ${items.map((item) => html`
        <label class="segmented__option">
          <input type="radio" name="${name}" value="${item.id}" data-setting="${name}" ${String(item.id) === String(selected) ? 'checked' : ''}>
          <span>${item.icon && icon(item.icon)}${item.label}</span>
        </label>`)}
    </div>`;
}

function settingRow(label, description, control, id = '') {
  return html`
    <div class="setting-row">
      <div class="setting-row__text">
        ${id ? html`<label class="setting-row__label" for="${id}">${label}</label>` : html`<span class="setting-row__label">${label}</span>`}
        ${description && html`<p class="setting-row__description">${description}</p>`}
      </div>
      <div class="setting-row__control">${control}</div>
    </div>`;
}

function renderEventTypes() {
  const { eventTypes } = getState();
  return html`
    <ul role="list" class="type-list">
      ${eventTypes.map((type) => {
        const count = countEventsOfType(type.id);
        return html`
          <li class="type-row">
            <label class="type-row__colour" style="--swatch: ${type.colour}" title="Change colour">
              <span class="sr-only">Colour for ${type.name}</span>
              <input type="color" value="${type.colour}" data-type-colour="${type.id}">
            </label>
            <label class="sr-only" for="type-name-${type.id}">Name</label>
            <input class="input input--sm type-row__name" id="type-name-${type.id}" value="${type.name}" data-type-name="${type.id}" autocomplete="off">
            <label class="sr-only" for="type-group-${type.id}">Group for ${type.name}</label>
            <select class="select select--sm type-row__group" id="type-group-${type.id}" data-type-group="${type.id}">${options(EVENT_TYPE_GROUPS, type.group)}</select>
            <span class="type-row__count">${count ? pluralise(count, 'event') : ''}</span>
            ${type.id === 'other'
              ? html`<span class="type-row__spacer" title="The fallback type cannot be deleted"></span>`
              : html`<button type="button" class="icon-btn icon-btn--sm" data-type-delete="${type.id}" aria-label="Delete event type ${type.name}">${icon('trash')}</button>`}
          </li>`;
      })}
    </ul>
    <form class="type-add" data-type-add>
      <label class="sr-only" for="new-type-name">New event type</label>
      <input class="input input--sm" id="new-type-name" name="name" placeholder="New event type, e.g. Revision" autocomplete="off">
      <button type="submit" class="btn btn--sm btn--secondary">${icon('plus')}Add type</button>
    </form>`;
}

function render() {
  if (!el) return;
  const { settings, events, tasks, modules, notes } = getState();
  const usage = storageUsageBytes();

  renderPreservingFocus(el, html`
    <div class="view-sticky">
      <header class="view-header">
        <div>
          <h1 class="view-header__title" tabindex="-1">Settings</h1>
          <p class="view-header__subtitle">Changes are saved automatically.</p>
        </div>
      </header>
    </div>

    <div class="settings-layout">
      <section class="card settings-section" aria-labelledby="set-appearance">
        <div class="card__header"><h2 class="card__title" id="set-appearance">${icon('palette')}Appearance</h2></div>
        <div class="card__body">
          ${settingRow('Theme', 'System follows your device’s light or dark mode.', segmented('theme', [
            { id: 'light', label: 'Light', icon: 'sun' },
            { id: 'dark', label: 'Dark', icon: 'moon' },
            { id: 'system', label: 'System', icon: 'monitor' },
          ], settings.theme, 'Theme'))}
          ${settingRow('Colour events by', 'Used when an event has no colour of its own.', segmented('colourBy', [
            { id: 'module', label: 'Module' },
            { id: 'type', label: 'Event type' },
          ], settings.colourBy, 'Colour events by'))}
        </div>
      </section>

      ${renderProfilesSection()}
      ${renderTermsSection()}

      <section class="card settings-section" aria-labelledby="set-timetable">
        <div class="card__header"><h2 class="card__title" id="set-timetable">${icon('timetable')}Timetable & calendar</h2></div>
        <div class="card__body">
          ${settingRow('First day of week', '', html`
            <select class="select select--sm" id="set-week-start" data-setting="weekStartsOn" data-type="number">${options(WEEK_STARTS, settings.weekStartsOn)}</select>`, 'set-week-start')}
          ${settingRow('Visible hours', 'The timetable widens automatically to fit any event outside this range.', html`
            <div class="field__row">
              <label class="sr-only" for="set-start-hour">Start hour</label>
              <select class="select select--sm" id="set-start-hour" data-setting="dayStartHour" data-type="number" aria-invalid="${String(Boolean(hourError))}">
                ${options(HOURS.slice(0, 24).map((hour) => ({ id: hour, label: fmtHour(hour) })), settings.dayStartHour)}
              </select>
              <span aria-hidden="true">to</span>
              <label class="sr-only" for="set-end-hour">End hour</label>
              <select class="select select--sm" id="set-end-hour" data-setting="dayEndHour" data-type="number" aria-invalid="${String(Boolean(hourError))}">
                ${options(HOURS.slice(1).map((hour) => ({ id: hour, label: hour === 24 ? 'Midnight' : fmtHour(hour) })), settings.dayEndHour)}
              </select>
            </div>
            ${hourError && html`<p class="field__error" role="alert">${hourError}</p>`}`)}
          ${settingRow('Time interval', 'Grid lines and drag-and-drop snapping.', html`
            <select class="select select--sm" id="set-interval" data-setting="timeInterval" data-type="number">
              ${options(TIME_INTERVAL_OPTIONS.map((minutes) => ({ id: minutes, label: `${minutes} minutes` })), settings.timeInterval)}
            </select>`, 'set-interval')}
          ${settingRow('Default event length', 'Used when adding a class by clicking the grid.', html`
            <select class="select select--sm" id="set-duration" data-setting="defaultEventDuration" data-type="number">
              ${options(DURATIONS.map((minutes) => ({ id: minutes, label: minutes < 60 ? `${minutes} minutes` : `${minutes / 60} hour${minutes === 60 ? '' : 's'}` })), settings.defaultEventDuration)}
            </select>`, 'set-duration')}
          ${settingRow('Clock format', '', segmented('timeFormat', [
            { id: '24h', label: '24-hour (14:00)' },
            { id: '12h', label: '12-hour (2pm)' },
          ], settings.timeFormat, 'Clock format'))}
          ${settingRow('Show weekends in timetable', '', html`
            <input type="checkbox" class="switch" id="set-weekends" data-setting="showWeekends" data-type="boolean" ${settings.showWeekends ? 'checked' : ''}>`, 'set-weekends')}
        </div>
      </section>

      ${renderGoogleSection()}

      <section class="card settings-section" aria-labelledby="set-types">
        <div class="card__header">
          <h2 class="card__title" id="set-types">${icon('layers')}Event types</h2>
          <span class="card__subtitle">Rename, recolour or add your own</span>
        </div>
        <div class="card__body">${renderEventTypes()}</div>
      </section>

      <section class="card settings-section" aria-labelledby="set-tasks">
        <div class="card__header"><h2 class="card__title" id="set-tasks">${icon('tasks')}Tasks</h2></div>
        <div class="card__body">
          ${settingRow('Default priority', 'For new tasks.', html`
            <select class="select select--sm" id="set-priority" data-setting="defaultPriority">${options(TASK_PRIORITIES, settings.defaultPriority)}</select>`, 'set-priority')}
          ${settingRow('Default task view', '', segmented('defaultTaskView', [
            { id: 'board', label: 'Board', icon: 'board' },
            { id: 'list', label: 'List', icon: 'list' },
          ], settings.defaultTaskView, 'Default task view'))}
        </div>
      </section>

      <section class="card settings-section" aria-labelledby="set-data">
        <div class="card__header"><h2 class="card__title" id="set-data">${icon('database')}Data</h2></div>
        <div class="card__body">
          <p class="settings-data__summary">
            ${pluralise(events.length, 'event')}, ${pluralise(tasks.length, 'task')}, ${pluralise(modules.length, 'module')} and ${pluralise(notes.length, 'note')}
            · ${(usage / 1024).toFixed(1)} KB stored on this computer.
          </p>
          ${!isPersistent && html`<p class="form-error-summary">Browser storage is unavailable, so changes will be lost when you close this tab. Export a backup to keep your data.</p>`}
          ${settingRow('Export backup', 'Download everything as a JSON file.', html`
            <button type="button" class="btn btn--secondary btn--sm" data-action="export">${icon('download')}Export</button>`)}
          ${settingRow('Import', 'Add profiles from an exported file (e.g. a friend’s timetable), or restore a full backup.', html`
            <label class="btn btn--secondary btn--sm file-button">
              ${icon('upload')}Import…
              <input type="file" accept="application/json,.json" data-action="import" class="sr-only">
            </label>`)}
          ${settingRow('Sample data', 'Replace the current profile’s data with a demo term to explore features.', html`
            <button type="button" class="btn btn--secondary btn--sm" data-action="sample">${icon('sparkles')}Load sample data</button>`)}
          ${settingRow('Clear all data', 'Permanently delete every profile and all of its data. Settings are kept.', html`
            <button type="button" class="btn btn--danger-ghost btn--sm" data-action="clear">${icon('trash')}Clear data</button>`)}
        </div>
      </section>

      <section class="card settings-section" aria-labelledby="set-about">
        <div class="card__header"><h2 class="card__title" id="set-about">${icon('info')}About</h2></div>
        <div class="card__body">
          <p class="muted-text">Temporal stores your data on this computer. Nothing is sent anywhere unless you connect Google Calendar, which only receives what goes in its Temporal calendar. Export regularly if you rely on it.</p>
          <div class="settings-about__actions">
            <button type="button" class="btn btn--ghost btn--sm" data-action="shortcuts">${icon('keyboard')}Keyboard shortcuts</button>
          </div>
        </div>
      </section>

      ${renderDeveloperSection()}
    </div>
  `.toString());
}

function coerce(target) {
  if (target.dataset.type === 'boolean') return target.checked;
  if (target.dataset.type === 'number') return Number(target.value);
  return target.value;
}

function handleSettingChange(target) {
  const key = target.dataset.setting;
  const value = coerce(target);
  const { settings } = getState();
  if (key === 'dayStartHour' || key === 'dayEndHour') {
    const start = key === 'dayStartHour' ? value : settings.dayStartHour;
    const end = key === 'dayEndHour' ? value : settings.dayEndHour;
    if (end <= start) {
      hourError = 'The end hour must be later than the start hour.';
      render();
      return;
    }
    hourError = '';
  }
  updateSettings({ [key]: value });
}

async function importBackup(input) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  let parsed;
  try {
    parsed = JSON.parse(await readFileAsText(file));
  } catch {
    toast('That file is not valid JSON.', { type: 'error' });
    return;
  }
  const result = validateImport(parsed);
  if (!result.ok) {
    toast(result.error, { type: 'error', duration: 7000 });
    return;
  }
  openImportDialog(result);
}

async function handleAction(action) {
  if (action === 'export') {
    exportBackup();
    toast('Backup downloaded');
  } else if (action === 'sample') {
    const { events, tasks, modules, notes } = getState();
    const hasData = events.length || tasks.length || modules.length || notes.length;
    if (hasData && !await confirmDialog({
      title: 'Replace this profile with sample data?',
      message: 'This profile’s events, tasks, modules and notes will be removed. Other profiles are not affected. Export a backup first if you want to keep them.',
      confirmLabel: 'Load sample data',
    })) return;
    loadSampleData();
    toast('Sample data loaded');
  } else if (action === 'clear') {
    const confirmed = await confirmDialog({
      title: 'Clear all data?',
      message: 'This permanently deletes every profile, with all of its events, tasks, modules, notes and planner entries stored in this browser. It cannot be undone.',
      confirmLabel: 'Delete everything',
      requireText: 'DELETE',
    });
    if (!confirmed) return;
    clearAllData();
    toast('All data cleared');
  } else if (action === 'shortcuts') {
    openShortcutsDialog();
  }
}

async function removeType(id) {
  const type = getState().eventTypes.find((item) => item.id === id);
  const count = countEventsOfType(id);
  const confirmed = await confirmDialog({
    title: `Delete “${type.name}”?`,
    message: count ? `${pluralise(count, 'event')} using this type will change to “Other”.` : 'This event type is not used by any events.',
    confirmLabel: 'Delete type',
  });
  if (!confirmed) return;
  deleteEventType(id);
  toast('Event type deleted');
}

/** Supports links such as #/settings/profiles. */
function scrollToSection(section) {
  if (!section || !el) return;
  const target = el.querySelector(`#settings-${CSS.escape(section)}`);
  target?.scrollIntoView({ block: 'start' });
}

export default {
  title: 'Settings',

  mount(container, params) {
    el = document.createElement('div');
    el.className = 'view settings-view';
    container.append(el);

    el.addEventListener('change', (event) => {
      const { target } = event;
      if (handleTermChange(target) || handleGoogleChange(target)) return;
      if (target.dataset.setting) handleSettingChange(target);
      else if (target.dataset.action === 'import') importBackup(target);
      else if (target.dataset.typeColour) updateEventType(target.dataset.typeColour, { colour: target.value });
      else if (target.dataset.typeGroup) updateEventType(target.dataset.typeGroup, { group: target.value });
      else if (target.dataset.typeName) {
        const name = target.value.trim();
        if (name) updateEventType(target.dataset.typeName, { name });
        else render();
      }
    });

    el.addEventListener('click', async (event) => {
      if (handleProfileClick(event) || handleDeveloperClick(event) || handleGoogleClick(event) || await handleTermClick(event)) return;
      const del = event.target.closest('[data-type-delete]');
      if (del) {
        removeType(del.dataset.typeDelete);
        return;
      }
      const button = event.target.closest('button[data-action]');
      if (button) handleAction(button.dataset.action);
    });

    el.addEventListener('submit', (event) => {
      if (!event.target.matches('[data-type-add]')) return;
      event.preventDefault();
      const input = event.target.elements.namedItem('name');
      const name = input.value.trim();
      if (!name) return;
      const type = createEventType({ name, colour: '#64748b', group: 'other' });
      input.value = '';
      toast(`Event type “${type.name}” added`);
    });

    render();
    scrollToSection(params[0]);
    // Sync status changes only redraw the Google Calendar card.
    stopWatchingGoogle = onGoogleStatus(() => refreshGoogleSection(el));
  },

  update(params) {
    render();
    scrollToSection(params[0]);
  },

  render,

  /** Keeps "synced 2 minutes ago" current. */
  tick() {
    refreshGoogleSection(el);
  },

  unmount() {
    stopWatchingGoogle?.();
    stopWatchingGoogle = null;
    el = null;
  },
};
