import { weekdayIndex } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { weekInfo } from '../models/terms.js';

/** "Semester 1 · Week 5" (or "· Break") for a displayed week; empty outside any term. */
export function teachingWeekBadge(days) {
  const monday = days.find((date) => weekdayIndex(date) === 1) || days[0];
  const info = weekInfo(monday);
  if (!info) return '';
  return info.week
    ? html`<span class="week-badge" title="Teaching week">${info.term.name} · Week ${info.week}</span>`
    : html`<span class="week-badge week-badge--break">${info.term.name} · Break</span>`;
}
