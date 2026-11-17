// What Temporal puts in the "Temporal" calendar in the user's Google account,
// as Google Calendar API event bodies. Pure: it reads only the state it's
// given, so the sync can build it for any profile and tests can check it.
//
// Included:
// - everything on the Calendar page (events added to Calendar, by choice or
//   by their category's default)
// - classes from the timetable, when `includeClasses` is on, unless Add to
//   Calendar was unticked on that class
// - tasks and assignment deadlines with a due date, when `includeTasks` is on
//
// A weekly event becomes one recurring Google event. Its dates come from
// Temporal's own occursOn(), so teaching weeks, breaks and skipped weeks
// match the timetable exactly: the weeks it doesn't run are EXDATEs.

import { CLASS_GROUP } from '../core/schema.js';
import {
  MINUTES_PER_DAY, WEEKDAY_KEYS, addDays, formatTime, minutesToTime, timeToMinutes, toISODate, weekdayIndex,
} from '../lib/dates.js';
import { formatWeekList, teachingWeekStart } from '../lib/weeks.js';
import { eventColour, eventGroup, eventIncludedInCalendar } from './events.js';
import { moduleLabel } from './modules.js';
import { occursOn } from './occurrences.js';
import { isDone, taskIncludedInCalendar, tasksOnActiveBoards } from './tasks.js';

export const SYNC_NOTE = 'Added by Temporal. Make changes in Temporal: edits made here are replaced when this item next syncs.';
const TASK_LENGTH_MINUTES = 30;
const MAX_SCAN_WEEKS = 520; // ten years

// Google Calendar's event colours: colorId and the colour Google shows.
export const GOOGLE_EVENT_COLOURS = [
  { id: '1', name: 'Lavender', hex: '#7986cb' },
  { id: '2', name: 'Sage', hex: '#33b679' },
  { id: '3', name: 'Grape', hex: '#8e24aa' },
  { id: '4', name: 'Flamingo', hex: '#e67c73' },
  { id: '5', name: 'Banana', hex: '#f6bf26' },
  { id: '6', name: 'Tangerine', hex: '#f4511e' },
  { id: '7', name: 'Peacock', hex: '#039be5' },
  { id: '8', name: 'Graphite', hex: '#616161' },
  { id: '9', name: 'Blueberry', hex: '#3f51b5' },
  { id: '10', name: 'Basil', hex: '#0b8043' },
  { id: '11', name: 'Tomato', hex: '#d50000' },
];
const GRAPHITE = '8';
const TOMATO = '11';

function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const delta = max - min;
  if (!delta) return { h: 0, s: 0, l };
  let h;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  return { h: (h * 60 + 360) % 360, s: delta / (1 - Math.abs(2 * l - 1)), l };
}

const CHROMATIC_COLOURS = GOOGLE_EVENT_COLOURS
  .filter((colour) => colour.id !== GRAPHITE)
  .map((colour) => ({ ...colour, ...hsl(colour.hex) }));

/** The Google colour nearest to `hex` (by hue, then lightness). Greys become Graphite; no colour gives null. */
export function googleColourId(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return null;
  const colour = hsl(hex.toLowerCase());
  if (colour.s < 0.18) return GRAPHITE;
  let best = null;
  let bestScore = Infinity;
  for (const option of CHROMATIC_COLOURS) {
    const hueGap = Math.abs(colour.h - option.h);
    const score = Math.min(hueGap, 360 - hueGap) + 30 * Math.abs(colour.l - option.l);
    if (score < bestScore) {
      best = option;
      bestScore = score;
    }
  }
  return best.id;
}

// Dates and times --------------------------------------------------------------

const dateTime = (date, time, timeZone) => ({ dateTime: `${date}T${time}:00`, timeZone });
const compactDate = (date) => date.replaceAll('-', '');
const compactTime = (time) => `${time.replace(':', '')}00`;
const earliest = (dates) => dates.filter(Boolean).sort()[0] || null;
const latest = (dates) => dates.filter(Boolean).sort().pop() || null;

/** A local date and time as a UTC stamp, e.g. "20261211T091500Z" (RRULE's UNTIL must be UTC). */
function utcStamp(date, time) {
  const [year, month, day] = date.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes).toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/[-:]/g, '');
}

/**
 * The dates of a weekly event as a Google recurrence: its first date, its last
 * date (null when it never ends), the interval in weeks, and the dates in
 * between that it skips. Null when it never occurs.
 */
export function weeklySeries(event, terms) {
  const { recurrence } = event;
  const term = recurrence.termId ? terms.find((item) => item.id === recurrence.termId) || null : null;
  // Weekly events without a start date also show in earlier weeks in
  // Temporal; Google needs a first date, so use the term or creation date.
  const anchor = recurrence.startDate || term?.startDate || toISODate(new Date(event.createdAt));
  const lastTeachingWeek = term && recurrence.weeks.length
    ? addDays(teachingWeekStart(term, recurrence.weeks[recurrence.weeks.length - 1]), 6)
    : null;
  const end = earliest([recurrence.endDate, term?.endDate, lastTeachingWeek]);

  let first = addDays(anchor, (WEEKDAY_KEYS.indexOf(event.day) - weekdayIndex(anchor) + 7) % 7);
  for (let weeks = 0; !occursOn(event, first, terms); weeks += 1) {
    first = addDays(first, 7);
    if (weeks >= MAX_SCAN_WEEKS || (end && first > end)) return null;
  }

  // Past the last skipped date and break, only an end date stops the series.
  const settled = latest([first, ...recurrence.exceptions, ...(term ? term.breaks.map((gap) => gap.endDate) : [])]);
  const stepDays = 7 * (recurrence.interval > 1 && recurrence.startDate ? recurrence.interval : 1);
  const scanTo = end || addDays(settled, 7);
  const skipped = [];
  let last = first;
  for (let date = addDays(first, stepDays), count = 0; date <= scanTo && count < MAX_SCAN_WEEKS; date = addDays(date, stepDays), count += 1) {
    if (occursOn(event, date, terms)) last = date;
    else skipped.push(date);
  }
  return {
    first,
    until: end ? last : null,
    interval: stepDays / 7,
    skipped: end ? skipped.filter((date) => date < last) : skipped,
  };
}

function recurrenceRules({ until, interval, skipped }, startTime, timeZone) {
  const rule = ['FREQ=WEEKLY', interval > 1 && `INTERVAL=${interval}`, until && `UNTIL=${utcStamp(until, startTime)}`]
    .filter(Boolean)
    .join(';');
  const rules = [`RRULE:${rule}`];
  if (skipped.length) {
    rules.push(`EXDATE;TZID=${timeZone}:${skipped.map((date) => `${compactDate(date)}T${compactTime(startTime)}`).join(',')}`);
  }
  return rules;
}

// Event and task bodies -----------------------------------------------------------

const paragraphs = (...parts) => parts.filter(Boolean).join('\n\n');

function teachingWeeksLabel(recurrence, terms) {
  if (recurrence.freq !== 'weekly' || !recurrence.termId) return '';
  const term = terms.find((item) => item.id === recurrence.termId);
  if (!term) return '';
  if (!recurrence.weeks.length) return `${term.name}: every teaching week`;
  return `${term.name}: ${recurrence.weeks.length === 1 ? 'week' : 'weeks'} ${formatWeekList(recurrence.weeks, { display: true })}`;
}

function findModule(state, id) {
  return id ? state.modules.find((module) => module.id === id) || null : null;
}

function eventWanted(event, state, includeClasses) {
  if (typeof event.includeInCalendar === 'boolean') return event.includeInCalendar;
  return (includeClasses && eventGroup(event, state) === CLASS_GROUP) || eventIncludedInCalendar(event, state);
}

function eventBody(event, state, timeZone) {
  let first = event.date;
  let recurrence = null;
  if (event.recurrence.freq === 'weekly') {
    const series = weeklySeries(event, state.terms);
    if (!series) return null;
    first = series.first;
    recurrence = recurrenceRules(series, event.startTime, timeZone);
  } else if (event.recurrence.freq !== 'none') {
    return null;
  }

  const type = state.eventTypes.find((item) => item.id === event.typeId);
  const module = findModule(state, event.moduleId);
  const details = [
    [type?.name, module && moduleLabel(module)].filter(Boolean).join(' · '),
    event.lecturer && `Lecturer: ${event.lecturer}`,
    teachingWeeksLabel(event.recurrence, state.terms),
  ].filter(Boolean).join('\n');
  const colorId = googleColourId(eventColour(event, state));

  return {
    summary: event.title,
    ...(event.location ? { location: event.location } : {}),
    description: paragraphs(details, event.notes.trim(), SYNC_NOTE),
    start: dateTime(first, event.startTime, timeZone),
    end: dateTime(first, event.endTime, timeZone),
    ...(recurrence ? { recurrence } : {}),
    ...(colorId ? { colorId } : {}),
  };
}

function taskSpan(task, timeZone) {
  if (!task.dueTime) return { start: { date: task.dueDate }, end: { date: addDays(task.dueDate, 1) } };
  const endMinutes = timeToMinutes(task.dueTime) + TASK_LENGTH_MINUTES;
  const endDate = endMinutes >= MINUTES_PER_DAY ? addDays(task.dueDate, 1) : task.dueDate;
  return {
    start: dateTime(task.dueDate, task.dueTime, timeZone),
    end: dateTime(endDate, minutesToTime(endMinutes % MINUTES_PER_DAY), timeZone),
  };
}

function taskBody(task, state, timeZone) {
  const assignment = task.kind === 'assignment';
  const done = isDone(task);
  const module = findModule(state, task.moduleId);
  const details = [
    module && moduleLabel(module),
    task.dueTime && `Due at ${formatTime(task.dueTime, state.settings.timeFormat)}`,
    done && 'Completed',
  ].filter(Boolean).join('\n');
  // Deadlines stand out in red, as they do in Temporal; tasks use their module's colour.
  const colorId = assignment ? TOMATO : googleColourId(module?.colour);

  return {
    summary: `${done ? '✓ ' : ''}${assignment ? 'Deadline' : 'Task'}: ${task.title}`,
    description: paragraphs(details, task.description.trim(), SYNC_NOTE),
    ...taskSpan(task, timeZone),
    // Shows as free time, so it doesn't block meeting invitations.
    transparency: 'transparent',
    ...(colorId ? { colorId } : {}),
  };
}

/**
 * Everything to put in Google Calendar for one profile, as [{ key, body }].
 * `state` is a workspace plus `settings`, like getState(). Keys name the
 * source record ("event:evt_…", "task:task_…"), so the sync can tell which
 * Google event belongs to which record.
 */
export function googleCalendarItems(state, { includeClasses = true, includeTasks = true, timeZone = 'UTC' } = {}) {
  const items = [];
  for (const event of state.events) {
    if (!eventWanted(event, state, includeClasses)) continue;
    const body = eventBody(event, state, timeZone);
    if (body) items.push({ key: `event:${event.id}`, body });
  }
  if (includeTasks) {
    for (const task of tasksOnActiveBoards(state)) {
      if (task.dueDate && taskIncludedInCalendar(task)) items.push({ key: `task:${task.id}`, body: taskBody(task, state, timeZone) });
    }
  }
  return items;
}
