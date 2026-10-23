// The application's data model: constants, defaults and normalisers.
//
// Every record that enters the store passes through a normaliser, whether it
// comes from a form, from localStorage or from an imported backup. That keeps
// the rest of the code free from defensive checks and makes schema changes
// (see `migrate`) a single-file concern.
//
// Stored document (version 6):
//   { version, activeProfileId, profiles: [...], workspaces: { [profileId]: Workspace }, settings }
// A workspace holds one person's events, tasks, task boards, modules, notes,
// event types, planner entries, term dates and study progress. Settings are
// shared by all profiles.

import {
  WEEKDAY_KEYS, isValidISODate, isValidTime, minutesToTime, startOfWeek, timeToMinutes, weekdayKey,
} from '../lib/dates.js';
import { asString, isPlainObject, parseTags, uid } from '../lib/utils.js';

export const SCHEMA_VERSION = 6;
// The app's original name. It prefixes the localStorage keys (termwise:data…)
// and marks backup files, so it stays as it is: changing it would hide saved
// data and make existing backups unrecognisable.
export const APP_ID = 'termwise';
export const DEFAULT_PROFILE_ID = 'profile_me';
// Tasks from before boards existed (v3 and earlier) are put on this board. A
// fixed id means importing an old backup twice still adds its tasks only once.
export const DEFAULT_BOARD_ID = 'board_main';
export const DEFAULT_BOARD_NAME = 'My tasks';
export const BOARD_NAME_MAX = 40;
export const COLUMN_NAME_MAX = 30;
export const WORKSPACE_KEYS = ['events', 'tasks', 'boards', 'modules', 'notes', 'eventTypes', 'planner', 'terms', 'progress'];

// Every board has one column per status. Boards can rename their columns, but
// tasks store the status id, so a renamed column keeps its tasks.
export const TASK_STATUSES = [
  { id: 'todo', label: 'To do' },
  { id: 'doing', label: 'Doing' },
  { id: 'waiting', label: 'Waiting' },
  { id: 'done', label: 'Done' },
];

export const TASK_PRIORITIES = [
  { id: 'low', label: 'Low', rank: 0 },
  { id: 'medium', label: 'Medium', rank: 1 },
  { id: 'high', label: 'High', rank: 2 },
  { id: 'urgent', label: 'Urgent', rank: 3 },
];

export const TASK_KINDS = [
  { id: 'task', label: 'Task' },
  { id: 'assignment', label: 'Assignment' },
];

// How far you've got with a lecture or workshop. Each stage includes the ones
// before it, so one value per session is enough.
export const STUDY_STAGES = [
  { id: 'attended', label: 'Attended', hint: 'Went to it, or caught up on the recording' },
  { id: 'reviewed', label: 'Reviewed', hint: 'Went back over the slides and your notes' },
  { id: 'revised', label: 'Revised', hint: 'Made revision notes or flashcards' },
  { id: 'tested', label: 'Tested', hint: 'Recalled it from memory or did practice questions' },
  { id: 'confident', label: 'Confident', hint: 'You could explain it to someone else' },
];
// Stored instead of a stage for a session that was cancelled or didn't apply.
export const SKIPPED_STAGE = 'skipped';
export const MAX_LECTURES_PER_WEEK = 6;
export const MAX_WORKSHOPS_PER_WEEK = 4;

// Kept as an object so that future options (daily, fortnightly, monthly…) can
// be added without changing the shape of stored events.
export const RECURRENCE_FREQUENCIES = [
  { id: 'none', label: 'Does not repeat' },
  { id: 'weekly', label: 'Every week' },
];

// Every event type belongs to one category. Categories drive the timetable and
// calendar filters ("Classes only" shows just the `class` category).
export const EVENT_TYPE_GROUPS = [
  { id: 'class', label: 'Classes', icon: 'cap', hint: 'Lectures, labs, workshops, tutorials, exams' },
  { id: 'study', label: 'Study', icon: 'modules', hint: 'Study sessions, dissertation, revision, coursework' },
  { id: 'extracurricular', label: 'Extracurricular', icon: 'briefcase', hint: 'Societies, startups, projects, meetings' },
  { id: 'social', label: 'Social', icon: 'users', hint: 'Hangouts, nights out, birthdays' },
  { id: 'wellbeing', label: 'Wellbeing', icon: 'heart', hint: 'Gym, running, reading, meditation, music' },
  { id: 'life', label: 'Life admin', icon: 'home', hint: 'Errands, appointments, chores, travel' },
  { id: 'other', label: 'Other', icon: 'more', hint: 'Anything else' },
];
export const CLASS_GROUP = 'class';

export const COLOUR_PALETTE = [
  { value: '#5b6cf0', name: 'Indigo' },
  { value: '#3b82f6', name: 'Blue' },
  { value: '#0ea5e9', name: 'Sky' },
  { value: '#14b8a6', name: 'Teal' },
  { value: '#22a55b', name: 'Green' },
  { value: '#84cc16', name: 'Lime' },
  { value: '#f59e0b', name: 'Amber' },
  { value: '#f97316', name: 'Orange' },
  { value: '#ef4444', name: 'Red' },
  { value: '#ec4899', name: 'Pink' },
  { value: '#a855f7', name: 'Purple' },
  { value: '#64748b', name: 'Slate' },
];

export const FALLBACK_COLOUR = '#8b8b99';

// Order in which new modules and profiles are given colours: neighbouring
// entries are far apart in hue, so the first few modules are easy to tell apart.
export const AUTO_COLOUR_SEQUENCE = [
  '#5b6cf0', '#f97316', '#14b8a6', '#ec4899', '#0ea5e9', '#a855f7',
  '#22a55b', '#f59e0b', '#ef4444', '#84cc16', '#3b82f6', '#64748b',
];

/** The first sequence colour not already used, cycling when all are taken. */
export function nextAutoColour(usedColours) {
  const used = new Set(usedColours);
  return AUTO_COLOUR_SEQUENCE.find((colour) => !used.has(colour))
    || AUTO_COLOUR_SEQUENCE[used.size % AUTO_COLOUR_SEQUENCE.length];
}

export const DEFAULT_EVENT_TYPES = [
  { id: 'lecture', name: 'Lecture', colour: '#5b6cf0', group: 'class' },
  { id: 'workshop', name: 'Workshop', colour: '#14b8a6', group: 'class' },
  { id: 'tutorial', name: 'Tutorial', colour: '#0ea5e9', group: 'class' },
  { id: 'lab', name: 'Lab', colour: '#22a55b', group: 'class' },
  { id: 'seminar', name: 'Seminar', colour: '#a855f7', group: 'class' },
  { id: 'drop-in', name: 'Drop-in Session', colour: '#84cc16', group: 'class' },
  { id: 'practical', name: 'Practical', colour: '#f97316', group: 'class' },
  { id: 'exam', name: 'Exam', colour: '#ef4444', group: 'class' },
  { id: 'study', name: 'Study Session', colour: '#3b82f6', group: 'study' },
  { id: 'dissertation', name: 'Dissertation', colour: '#4f46e5', group: 'study' },
  { id: 'revision', name: 'Revision', colour: '#0891b2', group: 'study' },
  { id: 'coursework', name: 'Coursework', colour: '#64748b', group: 'study' },
  { id: 'meeting', name: 'Meeting', colour: '#64748b', group: 'extracurricular' },
  { id: 'supervisor', name: 'Supervisor Meeting', colour: '#7c3aed', group: 'extracurricular' },
  { id: 'society', name: 'Society', colour: '#d946ef', group: 'extracurricular' },
  { id: 'startup', name: 'Startup / Project', colour: '#e11d48', group: 'extracurricular' },
  { id: 'social', name: 'Social', colour: '#ec4899', group: 'social' },
  { id: 'exercise', name: 'Gym & Exercise', colour: '#22a55b', group: 'wellbeing' },
  { id: 'running', name: 'Running', colour: '#65a30d', group: 'wellbeing' },
  { id: 'reading', name: 'Reading', colour: '#eab308', group: 'wellbeing' },
  { id: 'meditation', name: 'Meditation', colour: '#0d9488', group: 'wellbeing' },
  { id: 'music', name: 'Music Practice', colour: '#db2777', group: 'wellbeing' },
  { id: 'appointment', name: 'Appointment', colour: '#f59e0b', group: 'life' },
  { id: 'errands', name: 'Errands & Chores', colour: '#78716c', group: 'life' },
  { id: 'travel', name: 'Travel', colour: '#0ea5e9', group: 'life' },
  { id: 'other', name: 'Other', colour: FALLBACK_COLOUR, group: 'other' },
].map((type) => ({ ...type, builtIn: true }));

export const DEFAULT_SETTINGS = {
  theme: 'system', // 'light' | 'dark' | 'system'
  weekStartsOn: 1, // 0 = Sunday, 1 = Monday, 6 = Saturday
  dayStartHour: 6,
  dayEndHour: 23,
  timeInterval: 30, // minutes between grid lines; also the drag snapping step
  timeFormat: '24h', // '24h' | '12h'
  showWeekends: true,
  colourBy: 'module', // 'module' | 'type' — fallback colour when an event has none of its own
  defaultEventDuration: 60,
  defaultPriority: 'medium',
  defaultTaskView: 'board', // 'board' | 'list'
};

export const TIME_INTERVAL_OPTIONS = [5, 10, 15, 30, 60];
const WEEK_START_OPTIONS = [0, 1, 6];

export function createDefaultWorkspace() {
  return {
    events: [],
    tasks: [],
    boards: [createDefaultBoard()],
    modules: [],
    notes: [],
    eventTypes: DEFAULT_EVENT_TYPES.map((type) => ({ ...type })),
    planner: { dayNotes: {}, weekGoals: {} },
    terms: [],
    progress: {},
  };
}

export function createDefaultState() {
  return {
    version: SCHEMA_VERSION,
    activeProfileId: DEFAULT_PROFILE_ID,
    profiles: [{ id: DEFAULT_PROFILE_ID, name: 'Me', colour: AUTO_COLOUR_SEQUENCE[0], createdAt: new Date().toISOString() }],
    workspaces: { [DEFAULT_PROFILE_ID]: createDefaultWorkspace() },
    settings: { ...DEFAULT_SETTINGS },
  };
}

const nowStamp = () => new Date().toISOString();
const oneOf = (value, options, fallback) => (options.includes(value) ? value : fallback);
const ids = (list) => list.map((item) => item.id);
const validDateOrNull = (value) => (isValidISODate(value) ? value : null);
// Null follows the calendar default; booleans are explicit user preferences.
const calendarPreference = (value) => (typeof value === 'boolean' ? value : null);
const validColourOrNull = (value) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null);
const stampOrNull = (value) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);
const stamp = (value) => stampOrNull(value) || nowStamp();
const intInRange = (value, fallback, min, max) => (Number.isInteger(value) && value >= min && value <= max ? value : fallback);
const weekNumbers = (list) => (Array.isArray(list)
  ? [...new Set(list.filter((week) => Number.isInteger(week) && week >= 1 && week <= 60))].sort((a, b) => a - b)
  : []);

/**
 * A module's weekly teaching pattern for progress tracking, e.g. weeks 1–11
 * with 2 lectures and 1 workshop. Null means "suggest one from the timetable";
 * zero lectures and workshops means the module isn't tracked.
 */
function normaliseTeaching(raw) {
  if (!isPlainObject(raw)) return null;
  return {
    termId: asString(raw.termId) || null,
    weeks: weekNumbers(raw.weeks),
    lectures: intInRange(raw.lectures, 0, 0, MAX_LECTURES_PER_WEEK),
    workshops: intInRange(raw.workshops, 0, 0, MAX_WORKSHOPS_PER_WEEK),
  };
}

export function normaliseModule(raw) {
  if (!isPlainObject(raw)) return null;
  const name = asString(raw.name).trim();
  if (!name) return null;
  return {
    id: asString(raw.id) || uid('mod'),
    name,
    code: asString(raw.code).trim(),
    lecturer: asString(raw.lecturer).trim(),
    colour: validColourOrNull(raw.colour) || AUTO_COLOUR_SEQUENCE[0],
    description: asString(raw.description),
    teaching: normaliseTeaching(raw.teaching),
    createdAt: stamp(raw.createdAt),
    updatedAt: stamp(raw.updatedAt),
  };
}

export function normaliseEventType(raw) {
  if (!isPlainObject(raw)) return null;
  const name = asString(raw.name).trim();
  if (!name) return null;
  return {
    id: asString(raw.id) || uid('type'),
    name,
    colour: validColourOrNull(raw.colour) || FALLBACK_COLOUR,
    group: oneOf(raw.group, ids(EVENT_TYPE_GROUPS), 'other'),
    builtIn: Boolean(raw.builtIn),
  };
}

export function normaliseRecurrence(raw, legacyRecurring = false) {
  const source = isPlainObject(raw) ? raw : {};
  const freq = oneOf(source.freq, ids(RECURRENCE_FREQUENCIES), legacyRecurring ? 'weekly' : 'none');
  if (freq === 'none') return { freq: 'none' };
  const termId = asString(source.termId) || null;
  const weeks = termId ? weekNumbers(source.weeks) : [];
  return {
    freq,
    interval: Number.isInteger(source.interval) && source.interval > 0 ? source.interval : 1,
    startDate: validDateOrNull(source.startDate),
    endDate: validDateOrNull(source.endDate),
    exceptions: Array.isArray(source.exceptions) ? [...new Set(source.exceptions.filter(isValidISODate))].sort() : [],
    // Teaching weeks: with a termId the event only occurs during that term,
    // and only in the listed week numbers (every teaching week when empty).
    termId,
    weeks,
  };
}

export function normaliseEvent(raw) {
  if (!isPlainObject(raw)) return null;
  const title = asString(raw.title).trim();
  if (!title) return null;

  const recurrence = normaliseRecurrence(raw.recurrence, raw.recurring === true);
  const date = validDateOrNull(raw.date);
  if (recurrence.freq === 'none' && !date) return null;

  const startTime = isValidTime(raw.startTime) ? raw.startTime : null;
  if (!startTime) return null;
  let endTime = isValidTime(raw.endTime) ? raw.endTime : null;
  if (!endTime || timeToMinutes(endTime) <= timeToMinutes(startTime)) {
    endTime = minutesToTime(timeToMinutes(startTime) + 60);
  }

  const day = recurrence.freq === 'none'
    ? weekdayKey(date)
    : oneOf(raw.day, WEEKDAY_KEYS, date ? weekdayKey(date) : 'monday');

  return {
    id: asString(raw.id) || uid('evt'),
    title,
    typeId: asString(raw.typeId || raw.type) || 'other',
    includeInCalendar: calendarPreference(raw.includeInCalendar),
    moduleId: asString(raw.moduleId) || null,
    day,
    date: recurrence.freq === 'none' ? date : null,
    startTime,
    endTime,
    recurrence,
    location: asString(raw.location).trim(),
    lecturer: asString(raw.lecturer).trim(),
    notes: asString(raw.notes),
    colour: validColourOrNull(raw.colour),
    createdAt: stamp(raw.createdAt),
    updatedAt: stamp(raw.updatedAt),
  };
}

function normaliseSubtask(raw) {
  if (!isPlainObject(raw)) return null;
  const title = asString(raw.title).trim();
  if (!title) return null;
  return { id: asString(raw.id) || uid('sub'), title, done: Boolean(raw.done) };
}

export function normaliseTask(raw) {
  if (!isPlainObject(raw)) return null;
  const title = asString(raw.title).trim();
  if (!title) return null;
  const status = oneOf(raw.status, ids(TASK_STATUSES), 'todo');
  return {
    id: asString(raw.id) || uid('task'),
    title,
    description: asString(raw.description),
    kind: oneOf(raw.kind, ids(TASK_KINDS), 'task'),
    includeInCalendar: calendarPreference(raw.includeInCalendar),
    boardId: asString(raw.boardId) || null,
    status,
    priority: oneOf(raw.priority, ids(TASK_PRIORITIES), 'medium'),
    dueDate: validDateOrNull(raw.dueDate),
    dueTime: isValidTime(raw.dueTime) ? raw.dueTime : null,
    plannedDate: validDateOrNull(raw.plannedDate),
    moduleId: asString(raw.moduleId) || null,
    project: asString(raw.project).trim(),
    tags: parseTags(Array.isArray(raw.tags) ? raw.tags : []),
    subtasks: (Array.isArray(raw.subtasks) ? raw.subtasks : []).map(normaliseSubtask).filter(Boolean),
    notes: asString(raw.notes),
    order: Number.isFinite(raw.order) ? raw.order : Date.now(),
    createdAt: stamp(raw.createdAt),
    updatedAt: stamp(raw.updatedAt),
    completedAt: status === 'done' ? stamp(raw.completedAt) : null,
  };
}

/** One column per status, in status order. An empty name falls back to the status's own label. */
function normaliseColumns(raw) {
  const list = Array.isArray(raw) ? raw : [];
  return TASK_STATUSES.map((status) => {
    const stored = list.find((column) => isPlainObject(column) && column.id === status.id);
    return { id: status.id, name: asString(stored?.name).trim().slice(0, COLUMN_NAME_MAX) || status.label };
  });
}

/** A task board. `archivedAt` is set while the board is archived (read-only and tucked away). */
export function normaliseBoard(raw) {
  if (!isPlainObject(raw)) return null;
  return {
    id: asString(raw.id) || uid('board'),
    name: asString(raw.name).trim().slice(0, BOARD_NAME_MAX) || 'Untitled board',
    columns: normaliseColumns(raw.columns),
    archivedAt: stampOrNull(raw.archivedAt),
    createdAt: stamp(raw.createdAt),
    updatedAt: stamp(raw.updatedAt),
  };
}

export function createDefaultBoard() {
  return normaliseBoard({ id: DEFAULT_BOARD_ID, name: DEFAULT_BOARD_NAME });
}

export function normaliseNote(raw) {
  if (!isPlainObject(raw)) return null;
  return {
    id: asString(raw.id) || uid('note'),
    title: asString(raw.title).trim() || 'Untitled note',
    content: asString(raw.content),
    tags: parseTags(Array.isArray(raw.tags) ? raw.tags : []),
    moduleId: asString(raw.moduleId) || null,
    taskId: asString(raw.taskId) || null,
    eventId: asString(raw.eventId) || null,
    project: asString(raw.project).trim(),
    pinned: Boolean(raw.pinned),
    createdAt: stamp(raw.createdAt),
    updatedAt: stamp(raw.updatedAt),
  };
}

export function normaliseTerm(raw) {
  if (!isPlainObject(raw) || !isValidISODate(raw.startDate)) return null;
  const startDate = startOfWeek(raw.startDate, 1);
  const endDate = isValidISODate(raw.endDate) && raw.endDate >= startDate ? raw.endDate : null;
  const breaks = (Array.isArray(raw.breaks) ? raw.breaks : [])
    .filter((gap) => isPlainObject(gap) && isValidISODate(gap.startDate) && isValidISODate(gap.endDate) && gap.endDate >= gap.startDate)
    .map((gap) => ({ startDate: gap.startDate, endDate: gap.endDate }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  return {
    id: asString(raw.id) || uid('term'),
    name: asString(raw.name).trim() || 'Term',
    startDate,
    endDate,
    breaks,
  };
}

export function normaliseProfile(raw) {
  if (!isPlainObject(raw)) return null;
  return {
    id: asString(raw.id) || uid('profile'),
    name: asString(raw.name).trim().slice(0, 40) || 'Profile',
    colour: validColourOrNull(raw.colour) || AUTO_COLOUR_SEQUENCE[0],
    createdAt: stamp(raw.createdAt),
  };
}

export function normaliseSettings(raw) {
  const source = isPlainObject(raw) ? raw : {};
  const settings = {
    theme: oneOf(source.theme, ['light', 'dark', 'system'], DEFAULT_SETTINGS.theme),
    weekStartsOn: oneOf(source.weekStartsOn, WEEK_START_OPTIONS, DEFAULT_SETTINGS.weekStartsOn),
    dayStartHour: intInRange(source.dayStartHour, DEFAULT_SETTINGS.dayStartHour, 0, 23),
    dayEndHour: intInRange(source.dayEndHour, DEFAULT_SETTINGS.dayEndHour, 1, 24),
    timeInterval: oneOf(source.timeInterval, TIME_INTERVAL_OPTIONS, DEFAULT_SETTINGS.timeInterval),
    timeFormat: oneOf(source.timeFormat, ['24h', '12h'], DEFAULT_SETTINGS.timeFormat),
    showWeekends: typeof source.showWeekends === 'boolean' ? source.showWeekends : DEFAULT_SETTINGS.showWeekends,
    colourBy: oneOf(source.colourBy, ['module', 'type'], DEFAULT_SETTINGS.colourBy),
    defaultEventDuration: intInRange(source.defaultEventDuration, DEFAULT_SETTINGS.defaultEventDuration, 5, 720),
    defaultPriority: oneOf(source.defaultPriority, ids(TASK_PRIORITIES), DEFAULT_SETTINGS.defaultPriority),
    defaultTaskView: oneOf(source.defaultTaskView, ['board', 'list'], DEFAULT_SETTINGS.defaultTaskView),
  };
  if (settings.dayEndHour <= settings.dayStartHour) {
    settings.dayStartHour = DEFAULT_SETTINGS.dayStartHour;
    settings.dayEndHour = DEFAULT_SETTINGS.dayEndHour;
  }
  return settings;
}

function normalisePlanner(raw) {
  const source = isPlainObject(raw) ? raw : {};
  const dayNotes = {};
  if (isPlainObject(source.dayNotes)) {
    for (const [date, text] of Object.entries(source.dayNotes)) {
      if (isValidISODate(date) && typeof text === 'string' && text.trim()) dayNotes[date] = text;
    }
  }
  const weekGoals = {};
  if (isPlainObject(source.weekGoals)) {
    for (const [week, goals] of Object.entries(source.weekGoals)) {
      if (!isValidISODate(week) || !Array.isArray(goals)) continue;
      const clean = goals.map(normaliseSubtask).filter(Boolean);
      if (clean.length) weekGoals[week] = clean;
    }
  }
  return { dayNotes, weekGoals };
}

const PROGRESS_KEY = /^\d{1,2}:[LW]\d$/;
const PROGRESS_VALUES = new Set([...ids(STUDY_STAGES), SKIPPED_STAGE]);

/**
 * Study progress: { [moduleId]: { 'week:slot': stage } }, where the slot is
 * L1, L2… for lectures and W1… for workshops, e.g. { '3:L2': 'reviewed' }.
 * Sessions with no progress are simply absent.
 */
function normaliseProgress(raw, moduleIds) {
  const progress = {};
  if (!isPlainObject(raw)) return progress;
  for (const [moduleId, entries] of Object.entries(raw)) {
    if (!moduleIds.has(moduleId) || !isPlainObject(entries)) continue;
    const clean = Object.fromEntries(Object.entries(entries)
      .filter(([key, stage]) => PROGRESS_KEY.test(key) && PROGRESS_VALUES.has(stage)));
    if (Object.keys(clean).length) progress[moduleId] = clean;
  }
  return progress;
}

function normaliseList(list, normaliser) {
  if (!Array.isArray(list)) return { items: [], dropped: 0 };
  const seen = new Set();
  const items = [];
  for (const raw of list) {
    const item = normaliser(raw);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  return { items, dropped: list.length - items.length };
}

/**
 * A workspace always has at least one active (unarchived) board, so there is
 * always somewhere for new tasks to go.
 */
function normaliseBoards(list) {
  const result = normaliseList(list, normaliseBoard);
  if (!result.items.length) result.items.push(createDefaultBoard());
  if (result.items.every((board) => board.archivedAt)) result.items[0].archivedAt = null;
  return result;
}

const LEGACY_DEFAULT_HOURS = { start: 8, end: 22 };
// v3 replaced the university/general/personal type groups with categories.
const LEGACY_GROUPS = { university: 'class', general: 'other', personal: 'other' };

function migrateEventTypes(types) {
  const list = Array.isArray(types) ? types : [];
  const builtInGroups = Object.fromEntries(DEFAULT_EVENT_TYPES.map((type) => [type.id, type.group]));
  const regrouped = list.map((type) => (isPlainObject(type)
    ? { ...type, group: builtInGroups[type.id] || LEGACY_GROUPS[type.group] || type.group }
    : type));
  const present = new Set(regrouped.map((type) => type?.id));
  const added = DEFAULT_EVENT_TYPES.filter((type) => !present.has(type.id)).map((type) => ({ ...type }));
  return list.length ? [...regrouped, ...added] : list;
}

// Built-in types added after v3. Only workspaces older than the version that
// added a type are topped up, so a built-in type you later delete stays deleted.
const TYPES_ADDED_IN_V6 = ['supervisor'];

/** Adds the given built-in types, unless a type with that id or name is already there. */
function addBuiltInEventTypes(types, typeIds) {
  const list = Array.isArray(types) ? types : [];
  const taken = new Set(list.flatMap((type) => (isPlainObject(type) ? [type.id, asString(type.name).trim().toLowerCase()] : [])));
  const added = DEFAULT_EVENT_TYPES
    .filter((type) => typeIds.includes(type.id) && !taken.has(type.id) && !taken.has(type.name.toLowerCase()))
    .map((type) => ({ ...type }));
  return list.length ? [...list, ...added] : list;
}

/** Runs any schema migrations needed to bring stored data up to SCHEMA_VERSION. */
export function migrate(input) {
  let raw = { ...input };
  const version = Number.isInteger(raw.version) ? raw.version : 1;

  // v1 -> v2: the single flat workspace becomes the default profile.
  if (!isPlainObject(raw.workspaces)) {
    const workspace = Object.fromEntries(WORKSPACE_KEYS.filter((key) => key in raw).map((key) => [key, raw[key]]));
    raw = {
      version,
      settings: raw.settings,
      activeProfileId: DEFAULT_PROFILE_ID,
      profiles: [{ id: DEFAULT_PROFILE_ID, name: 'Me', colour: AUTO_COLOUR_SEQUENCE[0] }],
      workspaces: { [DEFAULT_PROFILE_ID]: workspace },
    };
  }
  // v3: regroup event types into categories and add the new built-in types.
  if (version < 3) {
    raw.workspaces = Object.fromEntries(Object.entries(raw.workspaces).map(([id, workspace]) => [
      id,
      isPlainObject(workspace) ? { ...workspace, eventTypes: migrateEventTypes(workspace.eventTypes) } : workspace,
    ]));
  }
  // v2 widened the default timetable from 08:00-22:00 to 06:00-23:00.
  if (version < 2 && isPlainObject(raw.settings)
    && raw.settings.dayStartHour === LEGACY_DEFAULT_HOURS.start && raw.settings.dayEndHour === LEGACY_DEFAULT_HOURS.end) {
    raw.settings = { ...raw.settings, dayStartHour: DEFAULT_SETTINGS.dayStartHour, dayEndHour: DEFAULT_SETTINGS.dayEndHour };
  }
  // v5 preferences are initialised by normaliseEvent/normaliseTask. This also
  // handles older imports passed directly to normaliseWorkspace. No records
  // are copied or re-keyed, and explicit booleans are retained.
  // v6: add the Supervisor Meeting event type.
  if (version < 6) {
    raw.workspaces = Object.fromEntries(Object.entries(raw.workspaces).map(([id, workspace]) => [
      id,
      isPlainObject(workspace) ? { ...workspace, eventTypes: addBuiltInEventTypes(workspace.eventTypes, TYPES_ADDED_IN_V6) } : workspace,
    ]));
  }
  return raw;
}

/**
 * Converts one person's data into a valid workspace, repairing dangling
 * references. Returns the workspace plus a count of discarded records.
 */
export function normaliseWorkspace(input) {
  const raw = isPlainObject(input) ? input : {};
  const modules = normaliseList(raw.modules, normaliseModule);
  const eventTypes = normaliseList(raw.eventTypes, normaliseEventType);
  const events = normaliseList(raw.events, normaliseEvent);
  const tasks = normaliseList(raw.tasks, normaliseTask);
  const boards = normaliseBoards(raw.boards);
  const notes = normaliseList(raw.notes, normaliseNote);

  const types = eventTypes.items.length ? eventTypes.items : DEFAULT_EVENT_TYPES.map((type) => ({ ...type }));
  if (!types.some((type) => type.id === 'other')) {
    types.push({ ...DEFAULT_EVENT_TYPES.find((type) => type.id === 'other') });
  }

  const terms = normaliseList(raw.terms, normaliseTerm);
  const moduleIds = new Set(modules.items.map((module) => module.id));
  const typeIds = new Set(types.map((type) => type.id));
  const termIds = new Set(terms.items.map((term) => term.id));
  const eventIds = new Set(events.items.map((event) => event.id));
  const taskIds = new Set(tasks.items.map((task) => task.id));
  const boardIds = new Set(boards.items.map((board) => board.id));
  // Tasks without a board (from before boards existed) go on the first active one.
  const homeBoardId = boards.items.find((board) => !board.archivedAt).id;
  const validModule = (id) => (id && moduleIds.has(id) ? id : null);

  for (const event of events.items) {
    event.moduleId = validModule(event.moduleId);
    if (!typeIds.has(event.typeId)) event.typeId = 'other';
    if (event.recurrence.termId && !termIds.has(event.recurrence.termId)) {
      event.recurrence = { ...event.recurrence, termId: null, weeks: [] };
    }
  }
  for (const module of modules.items) {
    if (module.teaching?.termId && !termIds.has(module.teaching.termId)) {
      module.teaching = { ...module.teaching, termId: null };
    }
  }
  for (const task of tasks.items) {
    task.moduleId = validModule(task.moduleId);
    if (!boardIds.has(task.boardId)) task.boardId = homeBoardId;
  }
  for (const note of notes.items) {
    note.moduleId = validModule(note.moduleId);
    if (note.eventId && !eventIds.has(note.eventId)) note.eventId = null;
    if (note.taskId && !taskIds.has(note.taskId)) note.taskId = null;
  }

  return {
    workspace: {
      events: events.items,
      tasks: tasks.items,
      boards: boards.items,
      modules: modules.items,
      notes: notes.items,
      eventTypes: types,
      planner: normalisePlanner(raw.planner),
      terms: terms.items,
      progress: normaliseProgress(raw.progress, moduleIds),
    },
    dropped: modules.dropped + eventTypes.dropped + events.dropped + tasks.dropped + boards.dropped + notes.dropped
      + terms.dropped,
  };
}

/**
 * Converts any plausible stored document (v1 onwards) into a fully valid
 * current document. Returns the state plus a count of discarded records.
 */
export function normaliseState(input) {
  const raw = migrate(isPlainObject(input) ? input : {});
  let profiles = normaliseList(raw.profiles, normaliseProfile).items;
  if (!profiles.length) profiles = createDefaultState().profiles;

  const workspaces = {};
  let dropped = 0;
  for (const profile of profiles) {
    const result = normaliseWorkspace(raw.workspaces?.[profile.id]);
    workspaces[profile.id] = result.workspace;
    dropped += result.dropped;
  }

  return {
    state: {
      version: SCHEMA_VERSION,
      activeProfileId: profiles.some((profile) => profile.id === raw.activeProfileId) ? raw.activeProfileId : profiles[0].id,
      profiles,
      workspaces,
      settings: normaliseSettings(raw.settings),
    },
    dropped,
  };
}

function countRecords(state) {
  const totals = { profiles: state.profiles.length, events: 0, tasks: 0, modules: 0, notes: 0 };
  for (const workspace of Object.values(state.workspaces)) {
    totals.events += workspace.events.length;
    totals.tasks += workspace.tasks.length;
    totals.modules += workspace.modules.length;
    totals.notes += workspace.notes.length;
  }
  return totals;
}

/** Validates a parsed backup file. Accepts both the export envelope and a bare state object. */
export function validateImport(parsed) {
  if (!isPlainObject(parsed)) {
    return { ok: false, error: 'The file does not contain a JSON object.' };
  }
  const data = isPlainObject(parsed.data) && parsed.app === APP_ID ? parsed.data : parsed;
  if (Number.isInteger(data.version) && data.version > SCHEMA_VERSION) {
    return { ok: false, error: 'This backup was created by a newer version of the app and cannot be imported.' };
  }
  if (isPlainObject(data.workspaces) || 'profiles' in data) {
    if (!Array.isArray(data.profiles) || !data.profiles.length || !isPlainObject(data.workspaces)) {
      return { ok: false, error: 'Invalid backup: the profiles or their data are missing.' };
    }
    const collections = ['events', 'tasks', 'boards', 'modules', 'notes', 'eventTypes', 'terms'];
    const invalid = Object.values(data.workspaces).some((workspace) => !isPlainObject(workspace)
      || collections.some((key) => key in workspace && !Array.isArray(workspace[key])));
    if (invalid) return { ok: false, error: 'Invalid backup: some profile data is not in the expected format.' };
  } else {
    const collections = ['events', 'tasks', 'modules', 'notes', 'eventTypes'];
    const present = collections.filter((key) => key in data);
    if (!present.length) {
      return { ok: false, error: 'This does not look like a Temporal backup: no events, tasks, modules or notes were found.' };
    }
    const invalid = present.filter((key) => !Array.isArray(data[key]));
    if (invalid.length) {
      return { ok: false, error: `Invalid backup: ${invalid.join(', ')} should be ${invalid.length > 1 ? 'lists' : 'a list'}.` };
    }
  }
  const { state, dropped } = normaliseState(data);
  return { ok: true, state, dropped, summary: countRecords(state) };
}
