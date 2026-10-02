// Term dates for the active profile (e.g. "Semester 1", Week 1 = 28 Sep),
// used to number teaching weeks and to limit classes to specific weeks.

import { normaliseTerm } from '../core/schema.js';
import { getState, insertItem, setState, updateItem } from '../core/store.js';
import { formatWeekList, teachingWeek, termForDate } from '../lib/weeks.js';

export function getTerms() {
  return [...getState().terms].sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export function getTerm(id) {
  return getState().terms.find((term) => term.id === id) || null;
}

/** { term, week } for a date, where week is null during a break. Null outside every term. */
export function weekInfo(date) {
  const term = termForDate(getState().terms, date);
  return term ? { term, week: teachingWeek(term, date) } : null;
}

/** "Semester 1 · weeks 1–6, 8–11, 13" for an event limited to teaching weeks. */
export function describeWeeks(recurrence) {
  const term = recurrence.termId ? getTerm(recurrence.termId) : null;
  if (!term) return '';
  if (!recurrence.weeks.length) return `${term.name} · every teaching week`;
  return `${term.name} · ${recurrence.weeks.length === 1 ? 'week' : 'weeks'} ${formatWeekList(recurrence.weeks, { display: true })}`;
}

export function createTerm(input) {
  const term = normaliseTerm({ ...input, id: undefined });
  if (!term) throw new Error('A term needs a start date.');
  return insertItem('terms', term);
}

export function updateTerm(id, changes) {
  return updateItem('terms', id, (term) => normaliseTerm({ ...term, ...changes, id }) || term);
}

/**
 * Deletes a term; classes limited to it go back to repeating every week, and
 * progress plans that used it fall back to the current term.
 */
export function deleteTerm(id) {
  setState((state) => ({
    terms: state.terms.filter((term) => term.id !== id),
    events: state.events.map((event) => (event.recurrence.termId === id
      ? { ...event, recurrence: { ...event.recurrence, termId: null, weeks: [] } }
      : event)),
    modules: state.modules.map((module) => (module.teaching?.termId === id
      ? { ...module, teaching: { ...module.teaching, termId: null } }
      : module)),
  }), { collection: 'terms', type: 'remove', id });
}
