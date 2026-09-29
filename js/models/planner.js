// Weekly planner data: a free-text note per day and a checklist of goals per week.
// Planned tasks themselves live on tasks (`plannedDate`), so the planner,
// task board and calendar all share one source of truth.

import { getState, setState } from '../core/store.js';
import { addDays, startOfWeek } from '../lib/dates.js';
import { uid } from '../lib/utils.js';

/**
 * Goals are keyed by the Monday of the ISO week containing the middle of the
 * displayed week, so they stay attached to the same week whichever day the
 * user chooses as the first day of the week.
 */
export function weekKey(weekStart) {
  return startOfWeek(addDays(weekStart, 3), 1);
}

export function getDayNote(date) {
  return getState().planner.dayNotes[date] || '';
}

export function setDayNote(date, text) {
  if (getDayNote(date) === text) return;
  setState((state) => {
    const dayNotes = { ...state.planner.dayNotes };
    if (text.trim()) dayNotes[date] = text;
    else delete dayNotes[date];
    return { planner: { ...state.planner, dayNotes } };
  }, { collection: 'planner', type: 'update' });
}

export function getWeekGoals(key) {
  return getState().planner.weekGoals[key] || [];
}

function setWeekGoals(key, goals) {
  setState((state) => {
    const weekGoals = { ...state.planner.weekGoals };
    if (goals.length) weekGoals[key] = goals;
    else delete weekGoals[key];
    return { planner: { ...state.planner, weekGoals } };
  }, { collection: 'planner', type: 'update' });
}

export function addWeekGoal(key, title) {
  const trimmed = title.trim();
  if (!trimmed) return;
  setWeekGoals(key, [...getWeekGoals(key), { id: uid('goal'), title: trimmed, done: false }]);
}

export function toggleWeekGoal(key, id) {
  setWeekGoals(key, getWeekGoals(key).map((goal) => (goal.id === id ? { ...goal, done: !goal.done } : goal)));
}

export function removeWeekGoal(key, id) {
  setWeekGoals(key, getWeekGoals(key).filter((goal) => goal.id !== id));
}
