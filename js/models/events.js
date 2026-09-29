import { CLASS_GROUP, EVENT_TYPE_GROUPS, FALLBACK_COLOUR, normaliseEvent } from '../core/schema.js';
import { getState, insertItem, setState, updateItem } from '../core/store.js';
import { WEEKDAY_KEYS, formatDate, minutesToTime, weekdayKey } from '../lib/dates.js';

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

export function eventsForModule(moduleId) {
  return getState().events.filter((event) => event.moduleId === moduleId);
}

export const WEEKDAY_OPTIONS = WEEKDAY_KEYS.map((key, index) => ({ id: key, index, label: capitalise(key) }));
