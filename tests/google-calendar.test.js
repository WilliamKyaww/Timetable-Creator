import assert from 'node:assert/strict';
import { test } from 'node:test';

// The models import the store, which needs a localStorage.
const saved = new Map();
globalThis.window = {
  localStorage: {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, String(value)),
    removeItem: (key) => saved.delete(key),
  },
  addEventListener() {},
};
const schema = await import('../js/core/schema.js');
const { addDays, toISODate } = await import('../js/lib/dates.js');
const { parseWeekList } = await import('../js/lib/weeks.js');
const { expandOccurrences } = await import('../js/models/occurrences.js');
const { googleCalendarItems, googleColourId, weeklySeries, SYNC_NOTE } = await import('../js/models/google-calendar.js');

const TZ = 'Europe/London';
const HORIZON = '2028-12-31';

function makeState({ events = [], tasks = [], terms = [], modules = [], boards = null, settings = {} } = {}) {
  const workspace = schema.createDefaultWorkspace();
  return {
    ...workspace,
    events: events.map((event) => schema.normaliseEvent(event)),
    tasks: tasks.map((task) => schema.normaliseTask(task)),
    terms: terms.map((term) => schema.normaliseTerm(term)),
    modules: modules.map((module) => schema.normaliseModule(module)),
    boards: boards ? boards.map((board) => schema.normaliseBoard(board)) : workspace.boards,
    settings: { ...schema.DEFAULT_SETTINGS, ...settings },
  };
}

const lecture = (changes = {}) => ({
  id: 'evt_lecture', title: 'Cloud Computing Lecture', typeId: 'lecture', day: 'monday',
  startTime: '09:15', endTime: '10:45', createdAt: '2026-09-01T10:00:00.000Z',
  recurrence: { freq: 'weekly' }, ...changes,
});

const semester = {
  id: 'term_1', name: 'Semester 1', startDate: '2026-09-28', endDate: '2027-02-05',
  breaks: [{ startDate: '2026-12-21', endDate: '2027-01-10' }],
};

const fromCompact = (text) => `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;

/** Expands a Google event the way Google would: RRULE weekly with INTERVAL/UNTIL, minus EXDATEs. */
function googleDates(body, horizon = HORIZON) {
  const first = (body.start.dateTime || body.start.date).slice(0, 10);
  if (!body.recurrence) return [first];
  const params = Object.fromEntries(body.recurrence[0].replace('RRULE:', '').split(';').map((part) => part.split('=')));
  assert.equal(params.FREQ, 'WEEKLY');
  const interval = Number(params.INTERVAL || 1);
  let until = horizon;
  if (params.UNTIL) {
    const stamp = params.UNTIL;
    assert.match(stamp, /^\d{8}T\d{6}Z$/);
    until = toISODate(new Date(Date.UTC(+stamp.slice(0, 4), +stamp.slice(4, 6) - 1, +stamp.slice(6, 8),
      +stamp.slice(9, 11), +stamp.slice(11, 13))));
  }
  const skipped = new Set();
  for (const line of body.recurrence.slice(1)) {
    assert.match(line, new RegExp(`^EXDATE;TZID=${TZ}:`));
    line.split(':')[1].split(',').forEach((value) => skipped.add(fromCompact(value)));
  }
  const dates = [];
  for (let date = first; date <= until && date <= horizon; date = addDays(date, 7 * interval)) {
    if (!skipped.has(date)) dates.push(date);
  }
  return dates;
}

function temporalDates(state, event) {
  return expandOccurrences([event], '2025-01-01', HORIZON, state.terms).map((occurrence) => occurrence.date);
}

function itemFor(state, key, options) {
  return googleCalendarItems(state, { timeZone: TZ, ...options }).find((item) => item.key === key);
}

test('a class limited to teaching weeks matches the timetable exactly, around the break and a skipped week', () => {
  const state = makeState({
    terms: [semester],
    events: [lecture({
      location: 'WAVB01', lecturer: 'Dr Example', moduleId: 'mod_cc',
      recurrence: { freq: 'weekly', termId: 'term_1', weeks: parseWeekList('1-6, 8-11, 13').weeks, exceptions: ['2026-10-12'] },
    })],
    modules: [{ id: 'mod_cc', name: 'Cloud Computing', code: 'CS3001', colour: '#f97316' }],
  });
  const { body } = itemFor(state, 'event:evt_lecture');

  assert.deepEqual(body.start, { dateTime: '2026-09-28T09:15:00', timeZone: TZ });
  assert.deepEqual(body.end, { dateTime: '2026-09-28T10:45:00', timeZone: TZ });
  assert.equal(body.summary, 'Cloud Computing Lecture');
  assert.equal(body.location, 'WAVB01');
  assert.equal(body.colorId, '6', 'orange modules become Tangerine');
  assert.equal(body.description, `Lecture · CS3001 · Cloud Computing\nLecturer: Dr Example\nSemester 1: weeks 1–6, 8–11, 13\n\n${SYNC_NOTE}`);
  assert.match(body.recurrence[0], /^RRULE:FREQ=WEEKLY;UNTIL=20270111T\d{6}Z$/);
  assert.equal(body.recurrence[1], `EXDATE;TZID=${TZ}:20261012T091500,20261109T091500,20261214T091500,20261221T091500,20261228T091500,20270104T091500`);
  assert.deepEqual(googleDates(body), temporalDates(state, state.events[0]));
});

test('weekly events without an end, with fortnightly intervals or terms without end dates match the timetable', () => {
  const openTerm = { id: 'term_open', name: 'Year', startDate: '2026-09-28', breaks: [{ startDate: '2026-12-21', endDate: '2027-01-03' }] };
  const state = makeState({
    terms: [openTerm],
    events: [
      lecture({ id: 'open', day: 'wednesday', recurrence: { freq: 'weekly', exceptions: ['2026-09-16'] } }),
      lecture({ id: 'fortnightly', recurrence: { freq: 'weekly', interval: 2, startDate: '2026-10-07', endDate: '2026-12-31' } }),
      lecture({ id: 'open-term', day: 'friday', recurrence: { freq: 'weekly', termId: 'term_open' } }),
    ],
  });
  const [open, fortnightly, openTerm2] = googleCalendarItems(state, { timeZone: TZ }).map((item) => item.body);

  // No start date or term: starts in the week it was created, and never ends.
  assert.equal(open.start.dateTime, '2026-09-02T09:15:00');
  assert.deepEqual(open.recurrence, ['RRULE:FREQ=WEEKLY', `EXDATE;TZID=${TZ}:20260916T091500`]);
  // Temporal also shows it in earlier weeks; Google starts at the first date.
  assert.deepEqual(googleDates(open), temporalDates(state, state.events[0]).filter((date) => date >= '2026-09-02'));

  assert.equal(fortnightly.start.dateTime, '2026-10-19T09:15:00');
  assert.match(fortnightly.recurrence[0], /^RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20261228T\d{6}Z$/);
  assert.deepEqual(googleDates(fortnightly), temporalDates(state, state.events[1]));

  assert.equal(openTerm2.recurrence[0], 'RRULE:FREQ=WEEKLY');
  assert.deepEqual(googleDates(openTerm2), temporalDates(state, state.events[2]));
});

test('events that never occur are left out', () => {
  const state = makeState({
    events: [lecture({ recurrence: { freq: 'weekly', startDate: '2026-10-06', endDate: '2026-10-11' } })],
  });
  assert.equal(weeklySeries(state.events[0], state.terms), null);
  assert.deepEqual(googleCalendarItems(state, { timeZone: TZ }), []);
});

test('classes follow the Classes option, other events follow Add to Calendar', () => {
  const state = makeState({
    events: [
      lecture({ id: 'class' }),
      lecture({ id: 'class-opted-out', includeInCalendar: false }),
      lecture({ id: 'study', typeId: 'study' }),
      lecture({ id: 'study-added', typeId: 'study', includeInCalendar: true }),
      lecture({ id: 'meeting', typeId: 'supervisor', recurrence: { freq: 'none' }, date: '2026-10-14' }),
      lecture({ id: 'social-removed', typeId: 'social', includeInCalendar: false }),
    ],
  });
  const keys = (options) => googleCalendarItems(state, { timeZone: TZ, ...options }).map((item) => item.key);
  assert.deepEqual(keys({ includeClasses: true }), ['event:class', 'event:study-added', 'event:meeting']);
  assert.deepEqual(keys({ includeClasses: false }), ['event:study-added', 'event:meeting']);

  const meeting = itemFor(state, 'event:meeting').body;
  assert.deepEqual(meeting.start, { dateTime: '2026-10-14T09:15:00', timeZone: TZ });
  assert.equal(meeting.recurrence, undefined);
});

test('dated tasks and deadlines go to Google unless opted out, archived or switched off', () => {
  const state = makeState({
    boards: [{ id: 'board_main', name: 'My tasks' }, { id: 'old', name: 'Last term', archivedAt: '2026-06-01T00:00:00.000Z' }],
    modules: [{ id: 'mod_cc', name: 'Cloud Computing', colour: '#14b8a6' }],
    tasks: [
      { id: 'deadline', title: 'Coursework', kind: 'assignment', dueDate: '2026-10-23', dueTime: '16:00', moduleId: 'mod_cc', boardId: 'board_main' },
      { id: 'late', title: 'Essay', kind: 'assignment', dueDate: '2026-10-23', dueTime: '23:45', boardId: 'board_main' },
      { id: 'task', title: 'Read chapter 3', dueDate: '2026-10-20', moduleId: 'mod_cc', status: 'done', boardId: 'board_main' },
      { id: 'undated', title: 'Someday', boardId: 'board_main' },
      { id: 'opted-out', title: 'Private', dueDate: '2026-10-20', includeInCalendar: false, boardId: 'board_main' },
      { id: 'archived', title: 'Old work', dueDate: '2026-10-20', boardId: 'old' },
    ],
  });
  const items = googleCalendarItems(state, { timeZone: TZ });
  assert.deepEqual(items.map((item) => item.key), ['task:deadline', 'task:late', 'task:task']);

  const [deadline, late, task] = items.map((item) => item.body);
  assert.equal(deadline.summary, 'Deadline: Coursework');
  assert.deepEqual(deadline.start, { dateTime: '2026-10-23T16:00:00', timeZone: TZ });
  assert.deepEqual(deadline.end, { dateTime: '2026-10-23T16:30:00', timeZone: TZ });
  assert.equal(deadline.colorId, '11', 'deadlines are Tomato');
  assert.equal(deadline.transparency, 'transparent');
  assert.match(deadline.description, /^Cloud Computing\nDue at 16:00\n\n/);

  assert.deepEqual(late.end, { dateTime: '2026-10-24T00:15:00', timeZone: TZ }, 'crosses midnight');

  assert.equal(task.summary, '✓ Task: Read chapter 3');
  assert.deepEqual(task.start, { date: '2026-10-20' });
  assert.deepEqual(task.end, { date: '2026-10-21' });
  assert.equal(task.colorId, '2', 'teal modules become Sage');

  assert.deepEqual(googleCalendarItems(state, { timeZone: TZ, includeTasks: false }), []);
});

test('the same records always produce the same bodies, so unchanged events are not rewritten', () => {
  const state = makeState({ terms: [semester], events: [lecture({ recurrence: { freq: 'weekly', termId: 'term_1' } })] });
  assert.deepEqual(googleCalendarItems(state, { timeZone: TZ }), googleCalendarItems(structuredClone(state), { timeZone: TZ }));
});

test('colours map to the nearest Google Calendar colour', () => {
  assert.equal(googleColourId('#64748b'), '8', 'slate is Graphite');
  assert.equal(googleColourId('#8b8b99'), '8');
  assert.equal(googleColourId('#ef4444'), '11', 'red is Tomato');
  assert.equal(googleColourId('#22a55b'), '10', 'green is Basil');
  assert.equal(googleColourId('#f97316'), '6', 'orange is Tangerine');
  assert.equal(googleColourId('#a855f7'), '3', 'purple is Grape');
  assert.equal(googleColourId('#f59e0b'), '5', 'amber is Banana');
  assert.equal(googleColourId('#0ea5e9'), '7', 'sky is Peacock');
  assert.ok(['1', '9'].includes(googleColourId('#5b6cf0')), 'indigo is Lavender or Blueberry');
  assert.equal(googleColourId(null), null);
  assert.equal(googleColourId('red'), null);
});
