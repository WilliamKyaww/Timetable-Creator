import { EVENT_TYPE_GROUPS, normaliseEventType } from '../core/schema.js';
import { getState, insertItem, setState, updateItem } from '../core/store.js';

export function getEventTypes() {
  return getState().eventTypes;
}

/** Event types grouped by category for <optgroup>s, with `first` listed first. */
export function groupedEventTypes(first = 'class') {
  const order = [first, ...EVENT_TYPE_GROUPS.map((group) => group.id).filter((id) => id !== first)];
  const types = getEventTypes();
  return order
    .map((groupId) => ({
      id: groupId,
      label: EVENT_TYPE_GROUPS.find((group) => group.id === groupId).label,
      types: types.filter((type) => type.group === groupId),
    }))
    .filter((group) => group.types.length);
}

export function findEventTypeByName(name) {
  const target = name.trim().toLowerCase();
  return getEventTypes().find((type) => type.name.toLowerCase() === target) || null;
}

/** Creates a custom event type, or returns the existing one with the same name. */
export function createEventType({ name, colour, group }) {
  const existing = findEventTypeByName(name);
  if (existing) return existing;
  const type = normaliseEventType({ name, colour, group, builtIn: false });
  if (!type) throw new Error('An event type needs a name.');
  return insertItem('eventTypes', type);
}

export function updateEventType(id, changes) {
  return updateItem('eventTypes', id, (type) => normaliseEventType({ ...type, ...changes, id, builtIn: type.builtIn }) || type);
}

export function countEventsOfType(id) {
  return getState().events.filter((event) => event.typeId === id).length;
}

/** Deletes an event type; events using it fall back to "Other". */
export function deleteEventType(id) {
  if (id === 'other') return;
  setState((state) => ({
    eventTypes: state.eventTypes.filter((type) => type.id !== id),
    events: state.events.map((event) => (event.typeId === id ? { ...event, typeId: 'other' } : event)),
  }), { collection: 'eventTypes', type: 'remove', id });
}
