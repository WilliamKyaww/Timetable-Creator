// Study progress: how far you've got with each lecture and workshop, week by
// week, for every module.
//
// A module's teaching plan (which teaching weeks it runs, and how many
// lectures and workshops each week) comes from `module.teaching`. Until you
// set one, it's suggested from the module's classes in the timetable, so a
// 2-hour weekly lecture becomes Lecture 1 and Lecture 2.
//
// Progress is stored per session as one stage (see STUDY_STAGES), keyed by
// teaching week and slot: progress[moduleId]['3:L2'] = 'reviewed'.

import {
  MAX_LECTURES_PER_WEEK, MAX_WORKSHOPS_PER_WEEK, SKIPPED_STAGE, STUDY_STAGES,
} from '../core/schema.js';
import { getState, setState } from '../core/store.js';
import { timeToMinutes, todayISO } from '../lib/dates.js';
import {
  latestTeachingWeek, teachingWeekCount, teachingWeekStart, termForDate,
} from '../lib/weeks.js';
import { isClass, isRecurring } from './events.js';
import { getModule, updateModule } from './modules.js';

// Used when neither the timetable nor the term dates say how many weeks a module runs.
const DEFAULT_WEEK_COUNT = 11;
const LECTURE_TYPE = /lecture/i;
const NOT_TAUGHT_TYPE = /exam|drop-in/i;

export { SKIPPED_STAGE, STUDY_STAGES };

export function stageInfo(stageId) {
  return STUDY_STAGES.find((stage) => stage.id === stageId) || null;
}

/** 0 for Attended up to 4 for Confident; -1 when not started (or skipped). */
export function stageRank(stageId) {
  return STUDY_STAGES.findIndex((stage) => stage.id === stageId);
}

const range = (count, from = 1) => Array.from({ length: Math.max(0, count) }, (_, index) => from + index);

function mostCommon(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** The term to use when a plan doesn't name one: the current term, else the latest started, else the first. */
function defaultTerm(state, today = todayISO()) {
  const sorted = [...state.terms].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return termForDate(state.terms, today)
    || sorted.filter((term) => term.startDate <= today).pop()
    || sorted[0]
    || null;
}

/**
 * A plan worked out from the module's weekly classes: their teaching weeks,
 * one lecture per hour of lecture-type classes, and one workshop for every
 * other class (labs, practicals, tutorials…). Null when it has no weekly classes.
 */
export function suggestedPlan(moduleId, state = getState()) {
  const classes = state.events.filter((event) => event.moduleId === moduleId && isRecurring(event) && isClass(event, state));
  if (!classes.length) return null;
  const termId = mostCommon(classes.map((event) => event.recurrence.termId).filter(Boolean)) || defaultTerm(state)?.id || null;
  const term = state.terms.find((item) => item.id === termId) || null;
  const inTerm = classes.filter((event) => !event.recurrence.termId || event.recurrence.termId === termId);

  const everyWeek = inTerm.some((event) => !event.recurrence.weeks.length);
  const weeks = everyWeek
    ? range(teachingWeekCount(term) || DEFAULT_WEEK_COUNT)
    : [...new Set(inTerm.flatMap((event) => event.recurrence.weeks))].sort((a, b) => a - b);

  let lectures = 0;
  let workshops = 0;
  for (const event of inTerm) {
    const typeName = state.eventTypes.find((type) => type.id === event.typeId)?.name || '';
    if (LECTURE_TYPE.test(typeName)) {
      const hours = (timeToMinutes(event.endTime) - timeToMinutes(event.startTime)) / 60;
      lectures += Math.max(1, Math.round(hours));
    } else if (!NOT_TAUGHT_TYPE.test(typeName)) {
      workshops += 1;
    }
  }
  return {
    termId,
    weeks,
    lectures: Math.min(lectures, MAX_LECTURES_PER_WEEK),
    workshops: Math.min(workshops, MAX_WORKSHOPS_PER_WEEK),
  };
}

/** The module's saved plan, or the timetable suggestion (marked `suggested`), or null. */
export function planFor(module, state = getState()) {
  if (module.teaching) return { ...module.teaching, suggested: false };
  const suggestion = suggestedPlan(module.id, state);
  return suggestion ? { ...suggestion, suggested: true } : null;
}

export function isTracked(plan) {
  return Boolean(plan && plan.weeks.length && plan.lectures + plan.workshops > 0);
}

/** The sessions in each week of a plan: Lecture 1, Lecture 2, Workshop… */
export function sessionSlots({ lectures, workshops }) {
  return [
    ...range(lectures).map((n) => ({ slot: `L${n}`, kind: 'lecture', label: lectures > 1 ? `Lecture ${n}` : 'Lecture' })),
    ...range(workshops).map((n) => ({ slot: `W${n}`, kind: 'workshop', label: workshops > 1 ? `Workshop ${n}` : 'Workshop' })),
  ];
}

export function planTerm(plan, state = getState()) {
  return state.terms.find((term) => term.id === plan.termId) || defaultTerm(state);
}

/**
 * Everything the progress views need for one module. Each week is marked
 * `past`, `current` or `future` relative to today's teaching week (or
 * `unknown` without term dates), and lists its sessions with their stage.
 */
export function moduleProgress(module, { state = getState(), today = todayISO() } = {}) {
  const plan = planFor(module, state);
  if (!isTracked(plan)) return { module, plan, tracked: false };

  const term = planTerm(plan, state);
  const currentWeek = term ? latestTeachingWeek(term, today) : null;
  const entries = state.progress[module.id] || {};
  const slots = sessionSlots(plan);

  const weeks = plan.weeks.map((week) => {
    let status = 'unknown';
    if (currentWeek !== null) status = week < currentWeek ? 'past' : week === currentWeek ? 'current' : 'future';
    return {
      week,
      status,
      start: term ? teachingWeekStart(term, week) : null,
      sessions: slots.map((slot) => {
        const key = `${week}:${slot.slot}`;
        return { ...slot, key, week, stage: entries[key] || null };
      }),
    };
  });

  // "So far" covers the weeks that have started. Skipped sessions don't count.
  const available = weeks
    .filter((week) => week.status === 'past' || week.status === 'current')
    .flatMap((week) => week.sessions)
    .filter((session) => session.stage !== SKIPPED_STAGE);
  const stageCounts = STUDY_STAGES.map((stage) => available.filter((session) => session.stage === stage.id).length);
  const catchUp = weeks
    .filter((week) => week.status === 'past')
    .flatMap((week) => week.sessions)
    .filter((session) => !session.stage).length;

  return {
    module,
    plan,
    tracked: true,
    term,
    currentWeek,
    weeks,
    summary: { total: available.length, notStarted: available.filter((session) => !session.stage).length, stageCounts, catchUp },
  };
}

/** 'Lecture 2' in week 3 of Cloud Computing → 'Cloud Computing · Week 3 Lecture 2'. */
function describeSession(moduleId, key) {
  const module = getModule(moduleId);
  const [week, slot] = key.split(':');
  const plan = module && planFor(module);
  const label = plan ? sessionSlots(plan).find((item) => item.slot === slot)?.label : slot;
  return `${module?.name || 'Module'} · Week ${week} ${label || slot}`;
}

/** Sets a session's stage (a STUDY_STAGES id or SKIPPED_STAGE), or clears it with null. */
export function setSessionStage(moduleId, key, stage) {
  const current = getState().progress[moduleId]?.[key] || null;
  if (current === stage) return;
  const session = describeSession(moduleId, key);
  let label = `Cleared ${session}`;
  if (stage === SKIPPED_STAGE) label = `Marked ${session} as didn't run`;
  else if (stage) label = `Marked ${session} as ${stageInfo(stage).label.toLowerCase()}`;

  setState((state) => {
    const entries = { ...state.progress[moduleId] };
    if (stage) entries[key] = stage;
    else delete entries[key];
    const progress = { ...state.progress };
    if (Object.keys(entries).length) progress[moduleId] = entries;
    else delete progress[moduleId];
    return { progress };
  }, { collection: 'progress', type: 'update', label });
}

/**
 * The stage after clicking `stageId` on a session's ladder: that stage, or one
 * step back when it's already the current stage (so a second click undoes it).
 */
export function nextStageOnClick(current, stageId) {
  if (current !== stageId) return stageId;
  return STUDY_STAGES[stageRank(stageId) - 1]?.id || null;
}

/** Saves a module's plan; null goes back to the timetable suggestion. */
export function savePlan(moduleId, plan) {
  return updateModule(moduleId, {
    teaching: plan && {
      termId: plan.termId || null,
      weeks: plan.weeks,
      lectures: plan.lectures,
      workshops: plan.workshops,
    },
  });
}
