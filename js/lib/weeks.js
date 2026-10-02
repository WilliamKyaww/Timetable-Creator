// University teaching-week helpers.
//
// A term has a Week 1 start date, an optional end date, and optional breaks
// (e.g. the Christmas vacation). Break weeks are not counted, so the first
// week back continues the numbering — matching how university timetables
// write "Weeks: 1-6, 8-11, 13".

import { addDays, diffInDays, startOfWeek } from './dates.js';

const MAX_WEEK = 60;

/**
 * Parses "1-6, 8-11, 13" (also "1 - 6", en dashes, spaces) into sorted week
 * numbers. Returns { weeks, error }; an empty string yields no weeks.
 */
export function parseWeekList(text) {
  const source = String(text ?? '').replace(/[‒-―]/g, '-').replace(/\s*-\s*/g, '-').trim();
  if (!source) return { weeks: [], error: '' };
  const weeks = new Set();
  for (const token of source.split(/[,;\s]+/).filter(Boolean)) {
    const match = token.match(/^(\d{1,2})(?:-(\d{1,2}))?$/);
    if (!match) return { weeks: [], error: `“${token}” is not a week number or range.` };
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    if (from < 1 || to > MAX_WEEK || to < from) return { weeks: [], error: `“${token}” is not a valid range.` };
    for (let week = from; week <= to; week += 1) weeks.add(week);
  }
  return { weeks: [...weeks].sort((a, b) => a - b), error: '' };
}

/** Formats [1,2,3,5] as "1-3, 5" (or with en dashes for display). */
export function formatWeekList(weeks, { display = false } = {}) {
  const dash = display ? '–' : '-';
  const parts = [];
  let start = null;
  let previous = null;
  for (const week of weeks) {
    if (start === null) {
      start = week;
    } else if (week !== previous + 1) {
      parts.push(start === previous ? `${start}` : `${start}${dash}${previous}`);
      start = week;
    }
    previous = week;
  }
  if (start !== null) parts.push(start === previous ? `${start}` : `${start}${dash}${previous}`);
  return parts.join(', ');
}

/** Teaching-week number of `date` within `term`, or null if outside it or in a break. */
export function teachingWeek(term, date) {
  if (!term || date < term.startDate || (term.endDate && date > term.endDate)) return null;
  const monday = startOfWeek(date, 1);
  const firstMonday = startOfWeek(term.startDate, 1);
  let week = diffInDays(firstMonday, monday) / 7 + 1;
  for (const gap of term.breaks) {
    const gapStart = startOfWeek(gap.startDate, 1);
    const gapEnd = startOfWeek(gap.endDate, 1);
    if (monday >= gapStart && monday <= gapEnd) return null;
    if (monday > gapEnd) week -= diffInDays(gapStart, gapEnd) / 7 + 1;
  }
  return week;
}

/** The Monday of teaching week `week` in `term`, skipping any breaks before it. */
export function teachingWeekStart(term, week) {
  let monday = addDays(startOfWeek(term.startDate, 1), (week - 1) * 7);
  for (const gap of term.breaks) {
    const gapStart = startOfWeek(gap.startDate, 1);
    if (monday >= gapStart) monday = addDays(monday, diffInDays(gapStart, startOfWeek(gap.endDate, 1)) + 7);
  }
  return monday;
}

/**
 * The latest teaching week that has started by `date`: the current week,
 * the last week before a break during one, the final week once the term is
 * over, and 0 before the term starts.
 */
export function latestTeachingWeek(term, date) {
  if (!term || date < term.startDate) return 0;
  let day = term.endDate && date > term.endDate ? term.endDate : date;
  for (const gap of [...term.breaks].reverse()) {
    const monday = startOfWeek(day, 1);
    if (monday >= startOfWeek(gap.startDate, 1) && monday <= startOfWeek(gap.endDate, 1)) {
      day = addDays(startOfWeek(gap.startDate, 1), -1);
    }
  }
  return day < term.startDate ? 0 : teachingWeek(term, day) ?? 0;
}

/** How many teaching weeks the term has, or null when it has no end date. */
export function teachingWeekCount(term) {
  return term?.endDate ? latestTeachingWeek(term, term.endDate) : null;
}

/** Whether `date` falls in one of the term's breaks. */
export function isInBreak(term, date) {
  const monday = startOfWeek(date, 1);
  return term.breaks.some((gap) => monday >= startOfWeek(gap.startDate, 1) && monday <= startOfWeek(gap.endDate, 1));
}

/** The term that `date` belongs to (latest start wins if terms overlap). */
export function termForDate(terms, date) {
  return [...terms]
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .find((term) => date >= term.startDate && (!term.endDate || date <= term.endDate)) || null;
}
