// Expands stored events (one-off or recurring) into concrete occurrences
// within a date range. Every view that shows events on dates goes through here,
// so new recurrence rules only need to be taught to `occursOn`.

import { getState } from '../core/store.js';
import {
  WEEKDAY_KEYS, addDays, diffInDays, now, nowMinutes, startOfWeek, timeToMinutes, todayISO, weekdayIndex,
} from '../lib/dates.js';
import { teachingWeek } from '../lib/weeks.js';

export function occurrenceKey(eventId, date) {
  return `${eventId}@${date}`;
}

/** Whether a weekly event limited to teaching weeks runs in the week of `date`. */
function inTeachingWeeks(recurrence, date, terms) {
  const term = terms.find((item) => item.id === recurrence.termId);
  if (!term) return true;
  const week = teachingWeek(term, date);
  if (week === null) return false;
  return !recurrence.weeks.length || recurrence.weeks.includes(week);
}

export function occursOn(event, date, terms = getState().terms) {
  const { recurrence } = event;
  if (recurrence.freq === 'none') return event.date === date;
  if (recurrence.freq === 'weekly') {
    if (WEEKDAY_KEYS[weekdayIndex(date)] !== event.day) return false;
    if (recurrence.startDate && date < recurrence.startDate) return false;
    if (recurrence.endDate && date > recurrence.endDate) return false;
    if (recurrence.exceptions.includes(date)) return false;
    if (recurrence.interval > 1 && recurrence.startDate) {
      const weeks = diffInDays(startOfWeek(recurrence.startDate), startOfWeek(date)) / 7;
      if (weeks % recurrence.interval !== 0) return false;
    }
    if (recurrence.termId && !inTeachingWeeks(recurrence, date, terms)) return false;
    return true;
  }
  return false;
}

function toOccurrence(event, date) {
  return {
    key: occurrenceKey(event.id, date),
    event,
    date,
    startMin: timeToMinutes(event.startTime),
    endMin: timeToMinutes(event.endTime),
  };
}

export function compareOccurrences(a, b) {
  return a.date.localeCompare(b.date)
    || a.startMin - b.startMin
    || a.endMin - b.endMin
    || a.event.title.localeCompare(b.event.title);
}

/** All occurrences of `events` between `from` and `to` (inclusive ISO dates), sorted. */
export function expandOccurrences(events, from, to, terms = getState().terms) {
  const occurrences = [];
  const dayCount = diffInDays(from, to) + 1;
  for (const event of events) {
    if (event.recurrence.freq === 'none') {
      if (event.date >= from && event.date <= to) occurrences.push(toOccurrence(event, event.date));
      continue;
    }
    const firstOffset = (WEEKDAY_KEYS.indexOf(event.day) - weekdayIndex(from) + 7) % 7;
    for (let offset = firstOffset; offset < dayCount; offset += 7) {
      const date = addDays(from, offset);
      if (occursOn(event, date, terms)) occurrences.push(toOccurrence(event, date));
    }
  }
  return occurrences.sort(compareOccurrences);
}

/** Occurrences that have not yet finished, starting from now, within `days` days. */
export function upcomingOccurrences(events, { days = 7, now: at = now() } = {}) {
  const today = todayISO();
  const minute = nowMinutes(at);
  return expandOccurrences(events, today, addDays(today, days))
    .filter((occ) => occ.date > today || occ.endMin > minute);
}
