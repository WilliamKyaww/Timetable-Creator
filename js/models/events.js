import { CLASS_GROUP, EVENT_TYPE_GROUPS, FALLBACK_COLOUR, normaliseEvent } from '../core/schema.js';
import { getState, insertItem, setState, updateItem } from '../core/store.js';
import {
  MINUTES_PER_DAY, WEEKDAY_KEYS, formatDate, minutesToTime, timeToMinutes, weekdayKey,
} from '../lib/dates.js';
import { clamp } from '../lib/utils.js';

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export function getEvent(id) {
  return getState().events.find((event) => event.id === id) || null;
}

export function getEventType(id) {
  const { eventTypes } = getState();
  return eventTypes.find((type) => type.id === id) || eventTypes.find((type) => type.id === 'other');
}

/** The category an event belongs to, taken from its event type. */
export function eventGroup(event, state = getState()) {
  return state.eventTypes.find((type) => type.id === event.typeId)?.group || 'other';
}

/** Explicit choices override the existing category default, including for classes. */
export function eventIncludedInCalendar(event, state = getState()) {
  return event.includeInCalendar ?? ![CLASS_GROUP, 'study', 'wellbeing'].includes(eventGroup(event, state));
}

export function isClass(event, state = getState()) {
  return eventGroup(event, state) === CLASS_GROUP;
}

export function groupInfo(groupId) {
  return EVENT_TYPE_GROUPS.find((group) => group.id === groupId) || EVENT_TYPE_GROUPS[EVENT_TYPE_GROUPS.length - 1];
}

/** Categories that at least one event uses, in display order (Classes always first). */
export function groupsInUse(state = getState()) {
  const used = new Set(state.events.map((event) => eventGroup(event, state)));
  return EVENT_TYPE_GROUPS.filter((group) => group.id === CLASS_GROUP || used.has(group.id));
}

export function eventColour(event, state = getState()) {
  if (event.colour) return event.colour;
  const module = event.moduleId && state.modules.find((mod) => mod.id === event.moduleId);
  const type = state.eventTypes.find((item) => item.id === event.typeId);
  const preferred = state.settings.colourBy === 'type' ? [type, module] : [module, type];
  return preferred.find(Boolean)?.colour || FALLBACK_COLOUR;
}

export function isRecurring(event) {
  return event.recurrence.freq !== 'none';
}

/** "Every Monday", "Every Monday · 5 Oct – 11 Dec" or "Tuesday 29 September 2026". */
export function describeSchedule(event) {
  if (!isRecurring(event)) {
    return formatDate(event.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  const { startDate, endDate, interval } = event.recurrence;
  const every = interval > 1 ? `Every ${interval} weeks on ${capitalise(event.day)}` : `Every ${capitalise(event.day)}`;
  const short = (iso) => formatDate(iso, { day: 'numeric', month: 'short' });
  if (startDate && endDate) return `${every} · ${short(startDate)} – ${short(endDate)}`;
  if (startDate) return `${every} · from ${short(startDate)}`;
  if (endDate) return `${every} · until ${short(endDate)}`;
  return every;
}

export function createEvent(input) {
  const event = normaliseEvent({ ...input, id: undefined, createdAt: undefined, updatedAt: undefined });
  if (!event) throw new Error('Event is missing a title, date or time.');
  return insertItem('events', event);
}

export function updateEvent(id, changes) {
  return updateItem('events', id, (event) => normaliseEvent({
    ...event,
    ...changes,
    id,
    createdAt: event.createdAt,
    updatedAt: new Date().toISOString(),
  }) || event);
}

/** Replaces an event wholesale (used by undo). */
export function restoreEvent(snapshot) {
  if (getEvent(snapshot.id)) {
    updateItem('events', snapshot.id, () => snapshot);
  } else {
    insertItem('events', snapshot);
  }
}

/** Deletes an event and unlinks its notes. Returns an undo function. */
export function deleteEvent(id) {
  const event = getEvent(id);
  if (!event) return () => {};
  const linkedNoteIds = new Set(getState().notes.filter((note) => note.eventId === id).map((note) => note.id));
  setState((state) => ({
    events: state.events.filter((item) => item.id !== id),
    notes: state.notes.map((note) => (note.eventId === id ? { ...note, eventId: null } : note)),
  }), { collection: 'events', type: 'remove', id });

  return () => setState((state) => ({
    events: [...state.events, event],
    notes: state.notes.map((note) => (linkedNoteIds.has(note.id) ? { ...note, eventId: id } : note)),
  }), { collection: 'events', type: 'insert', id });
}

export function duplicateEvent(id) {
  const event = getEvent(id);
  if (!event) return null;
  const { id: _id, createdAt, updatedAt, ...copy } = event;
  return createEvent({
    ...copy,
    recurrence: { ...event.recurrence, exceptions: [] },
  });
}

/** Removes a single date from a recurring event ("cancel this week's lecture"). */
export function skipOccurrence(id, date) {
  const event = getEvent(id);
  if (!event || !isRecurring(event)) return null;
  return updateEvent(id, {
    recurrence: { ...event.recurrence, exceptions: [...event.recurrence.exceptions, date] },
  });
}

/**
 * Moves an event to a new date/time (drag-and-drop). For a weekly event the
 * whole series moves to the new weekday.
 */
export function moveEvent(id, { date, startMin, endMin }) {
  const event = getEvent(id);
  if (!event) return null;
  const changes = { startTime: minutesToTime(startMin), endTime: minutesToTime(endMin) };
  if (isRecurring(event)) changes.day = weekdayKey(date);
  else changes.date = date;
  return updateEvent(id, changes);
}

// Similar sessions --------------------------------------------------------------
//
// Sessions with the same name and type (e.g. every "Gym", every "Dissertation")
// can be edited together. Each keeps its own day; the edit is mirrored:
// changed details are copied, a moved start time shifts every session by the
// same amount, and a changed duration is given to every session.

const MIRRORED_FIELDS = ['title', 'typeId', 'moduleId', 'location', 'lecturer', 'notes', 'colour', 'includeInCalendar'];
const MIRRORED_RECURRENCE = ['termId', 'weeks', 'startDate', 'endDate'];
const sameValue = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const titleKey = (title) => title.trim().toLowerCase();

/** Other events with the same name and type as `event`. */
export function similarEvents(event, state = getState()) {
  return state.events.filter((other) => other.id !== event.id
    && other.typeId === event.typeId
    && titleKey(other.title) === titleKey(event.title));
}

/** The changes that make `sibling` mirror an edit from `before` to `after`. */
function mirrorEdit(sibling, before, after) {
  const patch = {};
  for (const field of MIRRORED_FIELDS) {
    if (!sameValue(before[field], after[field])) patch[field] = after[field];
  }

  const oldStart = timeToMinutes(before.startTime);
  const newStart = timeToMinutes(after.startTime);
  const oldDuration = timeToMinutes(before.endTime) - oldStart;
  const newDuration = timeToMinutes(after.endTime) - newStart;
  if (newStart !== oldStart || newDuration !== oldDuration) {
    const siblingStart = timeToMinutes(sibling.startTime);
    const duration = newDuration !== oldDuration ? newDuration : timeToMinutes(sibling.endTime) - siblingStart;
    const start = clamp(siblingStart + newStart - oldStart, 0, MINUTES_PER_DAY - 1 - duration);
    patch.startTime = minutesToTime(start);
    patch.endTime = minutesToTime(start + duration);
  }

  if (isRecurring(sibling) && isRecurring(before) && isRecurring(after)
    && MIRRORED_RECURRENCE.some((key) => !sameValue(before.recurrence[key], after.recurrence[key]))) {
    patch.recurrence = {
      ...sibling.recurrence,
      ...Object.fromEntries(MIRRORED_RECURRENCE.map((key) => [key, after.recurrence[key]])),
    };
  }
  return patch;
}

/** Applies several event edits as a single change (one undo step). */
function commitEdits(edits, meta) {
  const now = new Date().toISOString();
  setState((state) => ({
    events: state.events.map((event) => {
      if (!edits.has(event.id)) return event;
      return normaliseEvent({ ...event, ...edits.get(event.id), id: event.id, createdAt: event.createdAt, updatedAt: now }) || event;
    }),
  }), { collection: 'events', type: 'update', ...meta });
}

/** Saves an edit to one event and mirrors it onto all its similar sessions. */
export function updateEventWithSimilar(id, changes) {
  const before = getEvent(id);
  if (!before) return { event: null, count: 0 };
  const after = normaliseEvent({ ...before, ...changes, id, createdAt: before.createdAt }) || before;
  const siblings = similarEvents(before);
  const edits = new Map([[id, changes], ...siblings.map((sibling) => [sibling.id, mirrorEdit(sibling, before, after)])]);
  commitEdits(edits, { id, label: `Edited ${siblings.length + 1} “${after.title}” sessions` });
  return { event: getEvent(id), count: siblings.length + 1 };
}

/**
 * Mirrors an edit that has already been saved (e.g. a drag in the timetable)
 * onto the other similar sessions. Returns how many were updated.
 */
export function applyEditToSimilar(before, after) {
  const siblings = similarEvents(before).filter((sibling) => sibling.id !== after.id);
  if (!siblings.length) return 0;
  commitEdits(new Map(siblings.map((sibling) => [sibling.id, mirrorEdit(sibling, before, after)])), {
    id: after.id,
    label: `Applied change to ${siblings.length} other “${after.title}” sessions`,
  });
  return siblings.length;
}

export function eventsForModule(moduleId) {
  return getState().events.filter((event) => event.moduleId === moduleId);
}

export const WEEKDAY_OPTIONS = WEEKDAY_KEYS.map((key, index) => ({ id: key, index, label: capitalise(key) }));
