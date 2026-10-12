// Calendar projections of the active workspace. No copied events or task IDs:
// edits, deletion, undo and profile changes are reflected on the next render.

import { EVENT_TYPE_GROUPS } from '../core/schema.js';
import { getState } from '../core/store.js';
import { groupBy } from '../lib/utils.js';
import { eventGroup, eventIncludedInCalendar } from './events.js';
import { expandOccurrences } from './occurrences.js';
import { compareByUrgency, taskIncludedInCalendar, tasksOnActiveBoards } from './tasks.js';

export const CALENDAR_TASK_SOURCES = [
  { id: 'tasks', label: 'Tasks', icon: 'check-circle', hint: 'Tasks with a due date' },
  { id: 'deadlines', label: 'Deadlines', icon: 'flag', hint: 'Assignment deadlines' },
];
export const CALENDAR_SOURCES = [
  ...EVENT_TYPE_GROUPS.map((group) => group.id),
  ...CALENDAR_TASK_SOURCES.map((source) => source.id),
];

/** Shared by deadline chips and the day summary, including tasks planned without a due date. */
export function calendarTaskMatches(task, { sources, moduleId, typeId } = {}) {
  return taskIncludedInCalendar(task)
    && (!sources || sources.has(task.kind === 'assignment' ? 'deadlines' : 'tasks'))
    && (!moduleId || task.moduleId === moduleId)
    && !typeId;
}

/** Inclusive ISO date range, retaining the original task and event records. */
export function collectCalendarItems(from, to, filters = {}, state = getState()) {
  const events = state.events.filter((event) => eventIncludedInCalendar(event, state)
    && (!filters.sources || filters.sources.has(eventGroup(event, state)))
    && (!filters.moduleId || event.moduleId === filters.moduleId)
    && (!filters.typeId || event.typeId === filters.typeId));
  const tasks = tasksOnActiveBoards(state).filter((task) => calendarTaskMatches(task, filters)
    && task.dueDate && task.dueDate >= from && task.dueDate <= to);
  return {
    occurrences: expandOccurrences(events, from, to, state.terms),
    tasksByDate: groupBy(tasks.sort(compareByUrgency), (task) => task.dueDate),
  };
}
