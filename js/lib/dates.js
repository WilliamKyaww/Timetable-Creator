// Date and time helpers.
//
// Calendar dates are stored as local "YYYY-MM-DD" strings and times of day as
// "HH:MM" strings. Keeping them as strings avoids timezone drift when data is
// serialised to localStorage or exported as JSON.

export const WEEKDAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
export const MINUTES_PER_DAY = 24 * 60;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

const pad2 = (value) => String(value).padStart(2, '0');

export function toISODate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseISODate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function isValidISODate(value) {
  if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) return false;
  return toISODate(parseISODate(value)) === value;
}

export function isValidTime(value) {
  return typeof value === 'string' && TIME_PATTERN.test(value);
}

// Offset applied to the real clock while a simulated time is set (see
// core/clock.js). Only "what time is it now" goes through here; record
// timestamps such as createdAt always use the real time.
let clockOffsetMs = 0;

export function setClockOffset(ms) {
  clockOffsetMs = Number.isFinite(ms) ? ms : 0;
}

/** The current date and time, as the app sees it. */
export function now() {
  return new Date(Date.now() + clockOffsetMs);
}

export function todayISO() {
  return toISODate(now());
}

export function addDays(iso, days) {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function addMonths(iso, months) {
  const date = parseISODate(iso);
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return toISODate(target);
}

/** Whole days from `from` to `to` (positive when `to` is later). DST-safe. */
export function diffInDays(from, to) {
  return Math.round((parseISODate(to) - parseISODate(from)) / MS_PER_DAY);
}

export function weekdayIndex(iso) {
  return parseISODate(iso).getDay();
}

export function weekdayKey(iso) {
  return WEEKDAY_KEYS[weekdayIndex(iso)];
}

export function startOfWeek(iso, weekStartsOn = 1) {
  const offset = (weekdayIndex(iso) - weekStartsOn + 7) % 7;
  return addDays(iso, -offset);
}

export function weekDates(iso, weekStartsOn = 1) {
  const start = startOfWeek(iso, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** Weekday indexes (0 = Sunday) in display order for the given first day of week. */
export function orderedWeekdays(weekStartsOn = 1) {
  return Array.from({ length: 7 }, (_, i) => (weekStartsOn + i) % 7);
}

export function startOfMonth(iso) {
  return `${iso.slice(0, 8)}01`;
}

export function isSameMonth(a, b) {
  return a.slice(0, 7) === b.slice(0, 7);
}

/** Weeks (arrays of 7 ISO dates) covering the month containing `iso`. */
export function monthMatrix(iso, weekStartsOn = 1) {
  const first = startOfMonth(iso);
  const weeks = [];
  let cursor = startOfWeek(first, weekStartsOn);
  do {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(cursor, i)));
    cursor = addDays(cursor, 7);
  } while (isSameMonth(cursor, first));
  return weeks;
}

export function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes) {
  const clamped = Math.min(Math.max(Math.round(totalMinutes), 0), MINUTES_PER_DAY - 1);
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

export function nowMinutes(date = now()) {
  return date.getHours() * 60 + date.getMinutes();
}

export function formatTime(time, format = '24h') {
  if (!isValidTime(time)) return '';
  if (format !== '12h') return time;
  const [hours, minutes] = time.split(':').map(Number);
  const suffix = hours < 12 ? 'am' : 'pm';
  const hour12 = hours % 12 || 12;
  return minutes === 0 ? `${hour12}${suffix}` : `${hour12}:${pad2(minutes)}${suffix}`;
}

export function formatHour(hour, format = '24h') {
  if (format !== '12h') return `${pad2(hour % 24)}:00`;
  const h = hour % 24;
  return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
}

export function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest}m`;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

const formatterCache = new Map();

export function formatDate(iso, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const key = JSON.stringify(options);
  if (!formatterCache.has(key)) formatterCache.set(key, new Intl.DateTimeFormat(undefined, options));
  return formatterCache.get(key).format(parseISODate(iso));
}

export function formatDateTimeStamp(timestamp) {
  if (!timestamp) return '';
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

/** "Today", "Tomorrow", "Yesterday", a weekday within the next week, otherwise "Mon 5 Oct". */
export function relativeDayLabel(iso, base = todayISO()) {
  const diff = diffInDays(base, iso);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return formatDate(iso, { weekday: 'long' });
  const sameYear = iso.slice(0, 4) === base.slice(0, 4);
  return formatDate(iso, sameYear
    ? { weekday: 'short', day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Describes a due date relative to today, with a tone used for styling. */
export function describeDueDate(iso, base = todayISO()) {
  const diff = diffInDays(base, iso);
  if (diff < 0) {
    const days = -diff;
    return { text: days === 1 ? 'Overdue by 1 day' : `Overdue by ${days} days`, tone: 'danger', diff };
  }
  if (diff === 0) return { text: 'Due today', tone: 'warning', diff };
  if (diff === 1) return { text: 'Due tomorrow', tone: 'warning', diff };
  if (diff < 7) return { text: `Due ${formatDate(iso, { weekday: 'long' })}`, tone: 'default', diff };
  return { text: `Due ${relativeDayLabel(iso, base)}`, tone: 'muted', diff };
}

export function isWithin(iso, from, to) {
  return iso >= from && iso <= to;
}
