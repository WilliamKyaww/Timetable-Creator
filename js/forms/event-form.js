// Create/edit form for timetable classes and personal calendar events.

import { CLASS_GROUP, COLOUR_PALETTE, EVENT_TYPE_GROUPS } from '../core/schema.js';
import { getState } from '../core/store.js';
import {
  formatDuration, isValidISODate, isValidTime, minutesToTime, orderedWeekdays, timeToMinutes, todayISO,
  weekDates, weekdayKey, WEEKDAY_KEYS,
} from '../lib/dates.js';
import { html } from '../lib/html.js';
import { formatWeekList, parseWeekList, termForDate } from '../lib/weeks.js';
import {
  createEvent, eventIncludedInCalendar, similarEvents, updateEvent, updateEventWithSimilar, WEEKDAY_OPTIONS,
} from '../models/events.js';
import { createEventType, getEventTypes, groupedEventTypes } from '../models/event-types.js';
import { getModules, moduleLabel } from '../models/modules.js';
import { getTerms } from '../models/terms.js';
import {
  applyErrors, bindColourPicker, colourPicker, readRadio, submitOnModEnter, trackDirty,
} from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { openModuleForm } from './module-form.js';

const NEW_OPTION = '__new__';
const DURATION_PRESETS = [30, 45, 60, 90, 120, 180];

/** `defaults.category` is 'personal' for general events; anything else means a class. */
function buildDefaults(defaults, settings) {
  const isClassDefault = defaults.category !== 'personal';
  const date = defaults.date || todayISO();
  const startTime = isValidTime(defaults.startTime) ? defaults.startTime : '09:00';
  const endTime = isValidTime(defaults.endTime)
    ? defaults.endTime
    : minutesToTime(timeToMinutes(startTime) + settings.defaultEventDuration);
  const repeat = defaults.repeat || (isClassDefault ? 'weekly' : 'none');
  return {
    title: defaults.title || '',
    typeId: defaults.typeId || (isClassDefault ? 'lecture' : 'other'),
    moduleId: defaults.moduleId || null,
    day: defaults.day || weekdayKey(date),
    date,
    startTime,
    endTime,
    recurrence: repeat === 'weekly'
      ? {
        freq: 'weekly',
        interval: 1,
        startDate: null,
        endDate: null,
        exceptions: [],
        // New classes follow the term they are added in, if any.
        termId: termForDate(getTerms(), defaults.referenceDate || date)?.id || null,
        weeks: [],
      }
      : { freq: 'none' },
    location: '',
    lecturer: '',
    notes: '',
    colour: null,
    includeInCalendar: typeof defaults.includeInCalendar === 'boolean' ? defaults.includeInCalendar : null,
  };
}

function typeGroup(typeId) {
  return getEventTypes().find((type) => type.id === typeId)?.group || 'other';
}

function typeOptions(selected) {
  return html`
    ${groupedEventTypes().map((group) => html`
      <optgroup label="${group.label}">
        ${group.types.map((type) => html`<option value="${type.id}" ${type.id === selected ? 'selected' : ''}>${type.name}</option>`)}
      </optgroup>`)}
    <option value="${NEW_OPTION}">+ New event type…</option>`;
}

function moduleOptions(selected) {
  return html`
    <option value="">No module</option>
    ${getModules().map((module) => html`<option value="${module.id}" ${module.id === selected ? 'selected' : ''}>${moduleLabel(module)}</option>`)}
    <option value="${NEW_OPTION}">+ New module…</option>`;
}

function segmented(name, items, selected, label) {
  return html`
    <div class="segmented segmented--block" role="radiogroup" aria-label="${label}">
      ${items.map((item) => html`
        <label class="segmented__option">
          <input type="radio" name="${name}" value="${item.id}" ${item.id === selected ? 'checked' : ''}>
          <span>${item.icon && icon(item.icon)}${item.label}</span>
        </label>`)}
    </div>`;
}

function renderBody(source, isRecurring, settings) {
  const days = orderedWeekdays(settings.weekStartsOn).map((index) => WEEKDAY_OPTIONS[index]);
  const duration = timeToMinutes(source.endTime) - timeToMinutes(source.startTime);
  const { startDate, endDate } = source.recurrence;
  const terms = getTerms();
  const termId = source.recurrence.termId || '';
  return html`
    <div class="event-form stack">
      <div class="field">
        <label class="field__label" for="ef-title">Event name</label>
        <input class="input input--lg" id="ef-title" name="title" value="${source.title}" placeholder="e.g. Algorithm Analysis Lecture" autocomplete="off" autofocus>
        <p class="field__error" data-error-for="title"></p>
      </div>

      <div class="form-grid">
        <div class="field">
          <label class="field__label" for="ef-type">Event type <span class="optional" data-type-category></span></label>
          <select class="select" id="ef-type" name="typeId">${typeOptions(source.typeId)}</select>
          <div class="inline-create" data-new-type hidden>
            <input class="input input--sm" name="newTypeName" placeholder="New type name" aria-label="New event type name" autocomplete="off">
            <label class="sr-only" for="ef-new-type-group">Category for the new type</label>
            <select class="select select--sm" id="ef-new-type-group" name="newTypeGroup">
              ${EVENT_TYPE_GROUPS.map((group) => html`<option value="${group.id}" ${group.id === typeGroup(source.typeId) ? 'selected' : ''}>${group.label}</option>`)}
            </select>
            <button type="button" class="btn btn--sm btn--primary" data-action="create-type">Add</button>
            <button type="button" class="btn btn--sm btn--ghost" data-action="cancel-type">Cancel</button>
          </div>
          <p class="field__error" data-error-for="newTypeName"></p>
        </div>
        <div class="field">
          <label class="field__label" for="ef-module">Module <span class="optional">(optional)</span></label>
          <select class="select" id="ef-module" name="moduleId">${moduleOptions(source.moduleId)}</select>
        </div>
      </div>

      <div class="field">
        <label class="check-label" for="ef-calendar">
          <input type="checkbox" class="checkbox" id="ef-calendar" name="includeInCalendar"
            ${eventIncludedInCalendar(source) ? 'checked' : ''} aria-describedby="ef-calendar-hint">
          <span>Add to Calendar</span>
        </label>
        <p class="field__hint" id="ef-calendar-hint">Show each occurrence on the Calendar page.</p>
      </div>

      <div class="form-section">
        <div class="field">
          <span class="field__label">Repeat</span>
          ${segmented('repeat', [
            { id: 'weekly', label: 'Every week', icon: 'repeat' },
            { id: 'none', label: 'Does not repeat', icon: 'calendar' },
          ], isRecurring ? 'weekly' : 'none', 'Repeat')}
        </div>
        <div class="form-grid form-grid--3 event-form__when">
          <div class="field" data-when="weekly">
            <label class="field__label" for="ef-day">Day</label>
            <select class="select" id="ef-day" name="day">
              ${days.map((day) => html`<option value="${day.id}" ${day.id === source.day ? 'selected' : ''}>${day.label}</option>`)}
            </select>
          </div>
          <div class="field" data-when="none">
            <label class="field__label" for="ef-date">Date</label>
            <input class="input" type="date" id="ef-date" name="date" value="${source.date || ''}">
            <p class="field__error" data-error-for="date"></p>
          </div>
          <div class="field">
            <label class="field__label" for="ef-start">Start time</label>
            <input class="input" type="time" id="ef-start" name="startTime" value="${source.startTime}">
            <p class="field__error" data-error-for="startTime"></p>
          </div>
          <div class="field">
            <label class="field__label" for="ef-end">End time <span class="optional" data-duration>(${formatDuration(Math.max(duration, 0))})</span></label>
            <input class="input" type="time" id="ef-end" name="endTime" value="${source.endTime}">
            <p class="field__error" data-error-for="endTime"></p>
          </div>
        </div>
        <div class="chip-row" aria-label="Set duration">
          ${DURATION_PRESETS.map((minutes) => html`
            <button type="button" class="chip" data-duration-preset="${minutes}" aria-pressed="${minutes === duration ? 'true' : 'false'}">${formatDuration(minutes)}</button>`)}
        </div>
        <div class="form-grid event-form__weeks" data-when="weekly">
          <div class="field">
            <label class="field__label" for="ef-term">Term</label>
            <select class="select" id="ef-term" name="termId">
              <option value="">Every week (no term)</option>
              ${terms.map((term) => html`<option value="${term.id}" ${term.id === termId ? 'selected' : ''}>${term.name}</option>`)}
            </select>
            ${!terms.length && html`<p class="field__hint">Add your term dates in Settings to use week numbers.</p>`}
          </div>
          <div class="field">
            <label class="field__label" for="ef-weeks">Teaching weeks <span class="optional">(optional)</span></label>
            <input class="input" id="ef-weeks" name="weeks" value="${formatWeekList(source.recurrence.weeks || [])}"
              placeholder="e.g. 1-6, 8-11, 13" autocomplete="off" ${termId ? '' : 'disabled'}>
            <p class="field__hint">Leave empty to repeat in every teaching week of the term.</p>
            <p class="field__error" data-error-for="weeks"></p>
          </div>
        </div>
        <details class="event-form__term" data-when="weekly" ${startDate || endDate ? 'open' : ''}>
          <summary>Limit to specific dates <span class="optional">(optional)</span></summary>
          <div class="form-grid">
            <div class="field">
              <label class="field__label" for="ef-from">First week</label>
              <input class="input" type="date" id="ef-from" name="startDate" value="${startDate || ''}">
            </div>
            <div class="field">
              <label class="field__label" for="ef-until">Last week</label>
              <input class="input" type="date" id="ef-until" name="endDate" value="${endDate || ''}">
              <p class="field__error" data-error-for="endDate"></p>
            </div>
          </div>
        </details>
      </div>

      <div class="form-section">
        <div class="form-grid">
          <div class="field">
            <label class="field__label" for="ef-location">Location <span class="optional">(optional)</span></label>
            <input class="input" id="ef-location" name="location" value="${source.location}" placeholder="e.g. Main Building, Room 1.02" autocomplete="off">
          </div>
          <div class="field" data-class-only>
            <label class="field__label" for="ef-lecturer">Lecturer <span class="optional">(optional)</span></label>
            <input class="input" id="ef-lecturer" name="lecturer" value="${source.lecturer}" placeholder="e.g. Dr Example" autocomplete="off">
          </div>
        </div>
        <div class="field">
          <span class="field__label">Colour</span>
          ${colourPicker({ name: 'colour', value: source.colour, allowAuto: true, autoLabel: 'Automatic (module or type colour)' })}
          <p class="field__hint">“A” uses the module or event type colour.</p>
        </div>
        <div class="field">
          <label class="field__label" for="ef-notes">Description / notes <span class="optional">(optional)</span></label>
          <textarea class="textarea" id="ef-notes" name="notes" rows="3" placeholder="Room changes, what to bring, links…">${source.notes}</textarea>
        </div>
      </div>
    </div>`;
}

/**
 * Opens the event form.
 * @param {object} [options]
 * @param {object} [options.event] Existing event to edit.
 * @param {object} [options.defaults] Prefill values for a new event
 *   ({ category, repeat, date, day, startTime, endTime, moduleId, typeId, referenceDate }).
 * @param {(event: object) => void} [options.onSaved]
 */
export function openEventForm({ event = null, defaults = {}, onSaved } = {}) {
  const { settings } = getState();
  const isEdit = Boolean(event);
  const source = event || buildDefaults(defaults, settings);
  const isRecurring = source.recurrence.freq !== 'none';
  const referenceDate = defaults.referenceDate || source.date || todayISO();
  // Other sessions with the same name and type, which the edit can also update.
  const similarCount = isEdit ? similarEvents(event).length : 0;

  const modal = openModal({
    title: isEdit ? 'Edit event' : typeGroup(source.typeId) === CLASS_GROUP ? 'New class' : 'New event',
    size: 'lg',
    form: true,
    closeOnBackdrop: false,
    body: renderBody(source, isRecurring, settings),
    footer: html`
      ${similarCount > 0 && html`
        <div class="modal__footer-start">
          <label class="check-label apply-similar" title="Each session keeps its own day. Changed details are copied, a moved start time shifts every session by the same amount, and a new duration is given to all of them.">
            <input type="checkbox" class="switch" name="applyToSimilar">
            <span>Apply to all ${similarCount + 1} “${event.title}” sessions</span>
          </label>
        </div>`}
      <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
      <button type="submit" class="btn btn--primary">${isEdit ? 'Save changes' : 'Add event'}</button>`,
    isDirty: () => dirty.isDirty(),
  });

  const { form } = modal;
  const dirty = trackDirty(form);
  const field = (name) => form.elements.namedItem(name);
  let calendarPreference = source.includeInCalendar ?? null;
  let previousTypeId = source.typeId;
  let previousModuleId = source.moduleId || '';
  let durationMinutes = timeToMinutes(source.endTime) - timeToMinutes(source.startTime);

  bindColourPicker(form);
  submitOnModEnter(form);

  const syncVisibility = () => {
    const repeat = readRadio(form, 'repeat');
    const group = typeGroup(field('typeId').value);
    if (calendarPreference === null) {
      field('includeInCalendar').checked = eventIncludedInCalendar({ typeId: field('typeId').value });
    }
    form.querySelectorAll('[data-when]').forEach((el) => { el.hidden = el.dataset.when !== repeat; });
    // Only classes have lecturers.
    form.querySelector('[data-class-only]').hidden = group !== CLASS_GROUP;
    form.querySelector('[data-type-category]').textContent = `(${EVENT_TYPE_GROUPS.find((g) => g.id === group)?.label || 'Other'})`;
  };

  const refreshDuration = () => {
    const start = field('startTime').value;
    const end = field('endTime').value;
    const label = form.querySelector('[data-duration]');
    if (isValidTime(start) && isValidTime(end) && timeToMinutes(end) > timeToMinutes(start)) {
      durationMinutes = timeToMinutes(end) - timeToMinutes(start);
      label.textContent = `(${formatDuration(durationMinutes)})`;
    } else {
      label.textContent = '';
    }
    form.querySelectorAll('[data-duration-preset]').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(Number(chip.dataset.durationPreset) === durationMinutes));
    });
  };

  const setEndFromDuration = (minutes) => {
    const start = field('startTime').value;
    if (!isValidTime(start)) return;
    field('endTime').value = minutesToTime(timeToMinutes(start) + minutes);
    refreshDuration();
  };

  const showNewType = (show) => {
    const row = form.querySelector('[data-new-type]');
    row.hidden = !show;
    if (show) row.querySelector('input').focus();
    else field('newTypeName').value = '';
  };

  const createTypeFromInput = () => {
    const name = field('newTypeName').value.trim();
    if (!name) {
      applyErrors(form, { newTypeName: 'Enter a name for the new type.' });
      return null;
    }
    const used = new Set(getEventTypes().map((type) => type.colour));
    const colour = (COLOUR_PALETTE.find((c) => !used.has(c.value)) || COLOUR_PALETTE[getEventTypes().length % COLOUR_PALETTE.length]).value;
    const type = createEventType({ name, colour, group: field('newTypeGroup').value });
    field('typeId').innerHTML = typeOptions(type.id);
    previousTypeId = type.id;
    showNewType(false);
    syncVisibility();
    applyErrors(form, {});
    toast(`Event type “${type.name}” created`);
    return type;
  };

  form.addEventListener('change', (e) => {
    const { name } = e.target;
    if (name === 'includeInCalendar') calendarPreference = e.target.checked;
    if (name === 'repeat') {
      const repeat = readRadio(form, 'repeat');
      // Keep day and date in sync so switching modes does not lose the choice.
      if (repeat === 'none') {
        const day = field('day').value;
        const match = weekDates(referenceDate, settings.weekStartsOn).find((date) => weekdayKey(date) === day);
        if (match) field('date').value = match;
      } else if (isValidISODate(field('date').value)) {
        field('day').value = weekdayKey(field('date').value);
      }
      syncVisibility();
    } else if (name === 'typeId') {
      if (field('typeId').value === NEW_OPTION) {
        field('typeId').value = previousTypeId;
        field('newTypeGroup').value = typeGroup(previousTypeId);
        showNewType(true);
      } else {
        previousTypeId = field('typeId').value;
        syncVisibility();
      }
    } else if (name === 'moduleId') {
      if (field('moduleId').value === NEW_OPTION) {
        field('moduleId').value = previousModuleId;
        openModuleForm({
          onSaved: (module) => {
            field('moduleId').innerHTML = moduleOptions(module.id);
            previousModuleId = module.id;
          },
        });
      } else {
        previousModuleId = field('moduleId').value;
      }
    } else if (name === 'endTime') {
      refreshDuration();
    } else if (name === 'termId') {
      field('weeks').disabled = !field('termId').value;
    }
  });

  // Moving the start time keeps the duration, like most calendar apps.
  field('startTime').addEventListener('change', () => setEndFromDuration(durationMinutes > 0 ? durationMinutes : settings.defaultEventDuration));

  form.addEventListener('click', (e) => {
    const preset = e.target.closest('[data-duration-preset]');
    if (preset) setEndFromDuration(Number(preset.dataset.durationPreset));
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'create-type') createTypeFromInput();
    if (action === 'cancel-type') showNewType(false);
  });

  field('newTypeName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createTypeFromInput();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      showNewType(false);
      field('typeId').focus();
    }
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.querySelector('[data-new-type]').hidden && field('newTypeName').value.trim()) createTypeFromInput();

    const value = (name) => (field(name)?.value ?? '').trim();
    const repeat = readRadio(form, 'repeat');
    const errors = {};
    if (!value('title')) errors.title = 'Give the event a name.';
    if (repeat === 'none' && !isValidISODate(value('date'))) errors.date = 'Choose a date.';
    if (!isValidTime(value('startTime'))) errors.startTime = 'Enter a start time.';
    if (!isValidTime(value('endTime'))) errors.endTime = 'Enter an end time.';
    else if (isValidTime(value('startTime')) && timeToMinutes(value('endTime')) <= timeToMinutes(value('startTime'))) {
      errors.endTime = 'End time must be after the start time.';
    }
    if (repeat === 'weekly' && value('startDate') && value('endDate') && value('endDate') < value('startDate')) {
      errors.endDate = 'The last week must be after the first week.';
    }
    const weekList = parseWeekList(value('termId') ? value('weeks') : '');
    if (repeat === 'weekly' && weekList.error) errors.weeks = `${weekList.error} Use a format like 1-6, 8-11, 13.`;
    if (!applyErrors(form, errors)) return;

    const typeId = value('typeId') === NEW_OPTION ? previousTypeId : value('typeId');
    const moduleId = value('moduleId') === NEW_OPTION ? previousModuleId : value('moduleId');
    const payload = {
      title: value('title'),
      typeId,
      includeInCalendar: calendarPreference,
      moduleId: moduleId || null,
      startTime: value('startTime'),
      endTime: value('endTime'),
      location: value('location'),
      lecturer: typeGroup(typeId) === CLASS_GROUP ? value('lecturer') : '',
      notes: field('notes').value,
      colour: readRadio(form, 'colour') || null,
    };
    if (repeat === 'weekly') {
      payload.day = WEEKDAY_KEYS.includes(value('day')) ? value('day') : 'monday';
      payload.date = null;
      payload.recurrence = {
        freq: 'weekly',
        interval: 1,
        startDate: value('startDate') || null,
        endDate: value('endDate') || null,
        exceptions: event?.recurrence.exceptions || [],
        termId: value('termId') || null,
        weeks: weekList.weeks,
      };
    } else {
      payload.date = value('date');
      payload.recurrence = { freq: 'none' };
    }

    let saved;
    if (isEdit && form.elements.namedItem('applyToSimilar')?.checked) {
      const result = updateEventWithSimilar(event.id, payload);
      saved = result.event;
      toast(`Updated all ${result.count} “${saved.title}” sessions`);
    } else {
      saved = isEdit ? updateEvent(event.id, payload) : createEvent(payload);
      toast(isEdit ? 'Event updated' : 'Event added successfully');
    }
    dirty.reset();
    modal.close();
    onSaved?.(saved);
  });

  syncVisibility();
  refreshDuration();
  return modal;
}
