import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

// Exercise the real persistence module without accessing desktop user data.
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
const store = await import('../js/core/store.js');
const events = await import('../js/models/events.js');
const tasks = await import('../js/models/tasks.js');
const calendar = await import('../js/models/calendar.js');
const profiles = await import('../js/models/profiles.js');
const storage = await import('../js/core/storage.js');
const { expandOccurrences } = await import('../js/models/occurrences.js');

const date = '2026-10-12';
const collect = (filters = {}) => calendar.collectCalendarItems(date, '2026-10-25', filters);
const calendarTasks = (filters) => [...collect(filters).tasksByDate.values()].flat();
const eventInput = (changes = {}) => ({
  title: 'Session', typeId: 'startup', date, startTime: '13:30', endTime: '14:30',
  recurrence: { freq: 'none' }, ...changes,
});
const assignmentInput = (changes = {}) => ({ title: 'Proposal', kind: 'assignment', dueDate: '2026-10-23', dueTime: '14:00', ...changes });

beforeEach(async () => {
  store.replaceState(schema.createDefaultState());
  await Promise.resolve();
  store.initStore(); // Clear history and load exactly what was persisted.
});

test('existing records gain nullable preferences without losing data or IDs', () => {
  const legacy = schema.createDefaultState();
  legacy.version = 4;
  const workspace = legacy.workspaces.profile_me;
  workspace.events = ['lecture', 'study', 'exercise', 'startup', 'social', 'appointment', 'other']
    .map((typeId) => ({ ...eventInput({ typeId }), id: typeId }));
  workspace.tasks = [{ ...assignmentInput(), id: 'old-assignment' }];
  const { state, dropped } = schema.normaliseState(legacy);
  assert.equal(state.version, schema.SCHEMA_VERSION);
  assert.equal(dropped, 0);
  const normalised = state.workspaces.profile_me;
  assert.deepEqual(normalised.events.map((event) => event.id), workspace.events.map((event) => event.id));
  assert.ok(normalised.events.every((event) => event.includeInCalendar === null));
  assert.deepEqual(normalised.events.map((event) => events.eventIncludedInCalendar(event, { ...normalised, settings: state.settings })),
    [false, false, false, true, true, true, true]);
  assert.equal(normalised.tasks[0].includeInCalendar, null);
  assert.equal(tasks.taskIncludedInCalendar(normalised.tasks[0]), true);
  assert.deepEqual(schema.normaliseState(state).state, state);
});

test('normalisers accept only boolean preferences and initialise old workspace imports', () => {
  for (const preference of [false, true, null, undefined, 'false', 0]) {
    const expected = typeof preference === 'boolean' ? preference : null;
    assert.equal(schema.normaliseEvent(eventInput({ includeInCalendar: preference })).includeInCalendar, expected);
    assert.equal(schema.normaliseTask(assignmentInput({ includeInCalendar: preference })).includeInCalendar, expected);
  }
  const result = schema.normaliseWorkspace({ tasks: [assignmentInput()], events: [eventInput()] });
  assert.equal(result.workspace.tasks[0].includeInCalendar, null);
  assert.equal(result.workspace.events[0].includeInCalendar, null);
});

test('event inclusion overrides every category without changing timetable occurrences', () => {
  for (const type of store.getState().eventTypes) {
    events.createEvent(eventInput({ title: type.name, typeId: type.id, includeInCalendar: true }));
    events.createEvent(eventInput({ title: `${type.name} excluded`, typeId: type.id, includeInCalendar: false }));
  }
  assert.equal(collect().occurrences.length, store.getState().eventTypes.length);
  assert.equal(expandOccurrences(store.getState().events, date, date).length, store.getState().eventTypes.length * 2);
});

test('editing, moving and reloading an event does not duplicate or reset its preference', async () => {
  const event = events.createEvent(eventInput({ includeInCalendar: false }));
  assert.equal(collect().occurrences.length, 0);
  events.updateEvent(event.id, { includeInCalendar: true });
  events.updateEvent(event.id, { title: 'Updated' });
  events.moveEvent(event.id, { date: '2026-10-13', startMin: 600, endMin: 660 });
  assert.equal(collect().occurrences.length, 1);
  assert.equal(collect().occurrences[0].date, '2026-10-13');
  await Promise.resolve();
  store.initStore();
  assert.equal(events.getEvent(event.id).includeInCalendar, true);
  assert.equal(collect().occurrences.length, 1);
  events.updateEvent(event.id, { includeInCalendar: false });
  await Promise.resolve();
  store.initStore();
  assert.equal(collect().occurrences.length, 0);
  assert.equal(store.getState().events.length, 1);
});

test('recurrence keeps teaching weeks, bounds and skipped dates on Calendar', () => {
  store.setState(() => ({ terms: [{ id: 'term', startDate: date, endDate: '2026-11-01', breaks: [] }] }));
  const event = events.createEvent(eventInput({
    typeId: 'lecture', day: 'monday', includeInCalendar: true,
    recurrence: { freq: 'weekly', termId: 'term', weeks: [1, 2], startDate: date, endDate: '2026-10-26' },
  }));
  assert.deepEqual(collect().occurrences.map((occ) => occ.date), [date, '2026-10-19']);
  events.skipOccurrence(event.id, date);
  assert.deepEqual(collect().occurrences.map((occ) => occ.key), [`${event.id}@2026-10-19`]);
});

test('similar-session edits, duplication and undo preserve calendar choices', () => {
  const first = events.createEvent(eventInput({ includeInCalendar: false }));
  const second = events.createEvent(eventInput({ date: '2026-10-13', includeInCalendar: false }));
  events.updateEventWithSimilar(first.id, { includeInCalendar: true });
  assert.equal(collect().occurrences.length, 2);
  store.undo();
  assert.equal(events.getEvent(second.id).includeInCalendar, false);
  assert.equal(collect().occurrences.length, 0);
  store.redo();
  assert.equal(collect().occurrences.length, 2);
  const duplicate = events.duplicateEvent(first.id);
  assert.equal(duplicate.includeInCalendar, true);
  assert.notEqual(duplicate.id, first.id);
  const undoDelete = events.deleteEvent(duplicate.id);
  assert.equal(collect().occurrences.length, 2);
  undoDelete();
  assert.equal(collect().occurrences.length, 3);
});

test('new assignments default to one deadline on their due date, retaining due time', () => {
  const task = tasks.createTask(assignmentInput());
  assert.equal(task.includeInCalendar, null);
  assert.deepEqual(collect().tasksByDate.get('2026-10-23'), [task]);
  assert.equal(calendarTasks()[0].dueTime, '14:00');
  assert.equal(collect().occurrences.length, 0);
  assert.equal(store.getState().events.length, 0);
});

test('explicit assignment opt-out survives reload, title, subtask, status and date edits', async () => {
  const task = tasks.createTask(assignmentInput());
  tasks.updateTask(task.id, { includeInCalendar: false });
  await Promise.resolve();
  store.initStore();
  tasks.updateTask(task.id, { title: 'Renamed', dueDate: '2026-10-24', subtasks: [tasks.newSubtask('Research')] });
  tasks.toggleSubtask(task.id, tasks.getTask(task.id).subtasks[0].id);
  tasks.toggleTaskDone(task.id);
  assert.equal(tasks.getTask(task.id).includeInCalendar, false);
  assert.equal(calendarTasks().length, 0);
  assert.equal(calendar.calendarTaskMatches(tasks.getTask(task.id)), false);
  await Promise.resolve();
  store.initStore();
  assert.equal(tasks.getTask(task.id).includeInCalendar, false);
  tasks.updateTask(task.id, { includeInCalendar: true });
  assert.equal(calendarTasks().length, 1);
});

test('kind transitions change the Calendar source while preserving defaults and explicit choices', () => {
  const task = tasks.createTask(assignmentInput({ kind: 'task' }));
  tasks.updateTask(task.id, { kind: 'assignment' });
  assert.equal(calendarTasks({ sources: new Set(['deadlines']) }).length, 1);
  assert.equal(calendarTasks({ sources: new Set(['tasks']) }).length, 0);
  tasks.updateTask(task.id, { kind: 'task' });
  assert.equal(calendarTasks({ sources: new Set(['deadlines']) }).length, 0);
  assert.equal(calendarTasks({ sources: new Set(['tasks']) }).length, 1);
  tasks.updateTask(task.id, { kind: 'assignment', includeInCalendar: false });
  tasks.updateTask(task.id, { kind: 'task' });
  tasks.updateTask(task.id, { kind: 'assignment' });
  assert.equal(tasks.getTask(task.id).includeInCalendar, false);
  assert.equal(calendarTasks().length, 0);
});

test('undated and invalid-dated assignments stay in Tasks without deadline entries', () => {
  const undated = tasks.createTask(assignmentInput({ dueDate: null, dueTime: null }));
  tasks.createTask(assignmentInput({ dueDate: '2026-02-30' }));
  assert.equal(store.getState().tasks.length, 2);
  assert.equal(calendarTasks().length, 0);
  tasks.updateTask(undated.id, { dueDate: date });
  assert.equal(calendarTasks().length, 1);
  tasks.updateTask(undated.id, { dueDate: null });
  assert.equal(calendarTasks().length, 0);
});

test('completion keeps the deadline; deletion and undo remove and restore it', () => {
  const task = tasks.createTask(assignmentInput());
  tasks.toggleTaskDone(task.id);
  assert.equal(calendarTasks()[0].status, 'done');
  const undoDelete = tasks.deleteTask(task.id);
  assert.equal(calendarTasks().length, 0);
  undoDelete();
  assert.equal(calendarTasks()[0].id, task.id);
});

test('archived boards and source, module and type filters still govern Calendar', () => {
  const task = tasks.createTask(assignmentInput());
  assert.equal(calendarTasks({ sources: new Set() }).length, 0);
  assert.equal(calendarTasks({ moduleId: 'another-module' }).length, 0);
  assert.equal(calendarTasks({ typeId: 'startup' }).length, 0);
  const event = events.createEvent(eventInput({ includeInCalendar: true }));
  assert.equal(collect({ sources: new Set(['social']) }).occurrences.length, 0);
  assert.equal(collect({ typeId: event.typeId }).occurrences.length, 1);
  store.setState((state) => ({ boards: state.boards.map((board) => ({ ...board, archivedAt: '2026-10-12T12:00:00Z' })) }));
  assert.equal(calendarTasks().length, 0);
  assert.equal(tasks.getTask(task.id).includeInCalendar, null);
});

test('backup round trips, legacy imports and repeated merges preserve preferences and IDs', () => {
  events.createEvent(eventInput({ includeInCalendar: true }));
  tasks.createTask(assignmentInput({ includeInCalendar: false }));
  const result = schema.validateImport(JSON.parse(storage.serialiseBackup(store.getData())));
  assert.equal(result.ok, true);
  assert.deepEqual(result.state, store.getData());
  store.replaceState(schema.createDefaultState());
  profiles.mergeIntoActiveProfile(result.state);
  profiles.mergeIntoActiveProfile(result.state);
  assert.equal(store.getState().events.length, 1);
  assert.equal(store.getState().tasks.length, 1);
  assert.equal(calendarTasks().length, 0);
  assert.equal(collect().occurrences.length, 1);
  const old = schema.validateImport({ version: 1, tasks: [assignmentInput()], events: [eventInput()] });
  assert.equal(old.ok, true);
  assert.equal(old.state.workspaces.profile_me.tasks[0].includeInCalendar, null);
});

test('profile switching keeps separate calendar records and preferences', () => {
  const task = tasks.createTask(assignmentInput({ includeInCalendar: false }));
  const originalId = store.getState().activeProfileId;
  const profile = profiles.createProfile({ name: 'Other', copy: 'none' });
  assert.equal(calendarTasks().length, 0);
  tasks.createTask(assignmentInput());
  assert.equal(calendarTasks().length, 1);
  profiles.switchProfile(originalId);
  assert.equal(tasks.getTask(task.id).includeInCalendar, false);
  assert.equal(calendarTasks().length, 0);
  profiles.switchProfile(profile.id);
  assert.equal(calendarTasks().length, 1);
});
