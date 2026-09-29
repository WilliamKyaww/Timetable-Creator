// Vertical time grid shared by the timetable and the calendar's week/day views.
//
// Events are absolutely positioned inside day columns using CSS custom
// properties (start minute and duration), so any start time — 09:15, 13:50 —
// maps exactly onto the grid. Overlapping events are laid out side by side.

import { fmtMinutes, fmtTimeRange } from '../core/format.js';
import { getState } from '../core/store.js';
import { MINUTES_PER_DAY, formatDate, nowMinutes, todayISO, weekdayIndex } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { clamp, groupBy } from '../lib/utils.js';
import { eventColour, getEventType, isClass } from '../models/events.js';
import { getModule } from '../models/modules.js';

const DRAG_THRESHOLD_PX = 4;
const AUTOSCROLL_EDGE_PX = 48;
const AUTOSCROLL_STEP_PX = 14;
const MIN_LINE_INTERVAL = 15; // finer grid lines become visual noise
const SLOT_HINT_MINUTES = 60;
const MIN_FIT_HOUR_PX = 40; // below this, 30-minute classes become unreadable
const MAX_FIT_HOUR_PX = 76;
// The click that follows a drag's pointerup must not open or create anything.
const CLICK_SUPPRESS_MS = 120;

/** The hours to display: the configured range, widened to fit every event. */
export function visibleRange(occurrences, settings = getState().settings) {
  let start = settings.dayStartHour * 60;
  let end = settings.dayEndHour * 60;
  for (const occ of occurrences) {
    start = Math.min(start, Math.floor(occ.startMin / 60) * 60);
    end = Math.max(end, Math.ceil(occ.endMin / 60) * 60);
  }
  return { start, end: Math.min(end, MINUTES_PER_DAY) };
}

/**
 * Assigns each occurrence a column within its cluster of overlapping events.
 * Returns Map(key → { col, cols }).
 */
export function layoutOverlaps(occurrences) {
  const sorted = [...occurrences].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const placement = new Map();
  let cluster = [];
  let columnEnds = [];
  let clusterEnd = -1;

  const closeCluster = () => {
    for (const occ of cluster) placement.get(occ.key).cols = columnEnds.length;
    cluster = [];
    columnEnds = [];
  };

  for (const occ of sorted) {
    if (occ.startMin >= clusterEnd) {
      closeCluster();
      clusterEnd = -1;
    }
    let col = columnEnds.findIndex((end) => end <= occ.startMin);
    if (col === -1) {
      col = columnEnds.length;
      columnEnds.push(occ.endMin);
    } else {
      columnEnds[col] = occ.endMin;
    }
    placement.set(occ.key, { col, cols: 1 });
    cluster.push(occ);
    clusterEnd = Math.max(clusterEnd, occ.endMin);
  }
  closeCluster();
  return placement;
}

function renderEvent(occ, place, { today, now }) {
  const { event } = occ;
  const type = getEventType(event.typeId);
  const module = getModule(event.moduleId);
  const isPast = occ.date < today || (occ.date === today && occ.endMin <= now);
  const meta = [type?.name, event.location].filter(Boolean).join(' · ');
  const label = [
    event.title,
    formatDate(occ.date, { weekday: 'long', day: 'numeric', month: 'long' }),
    fmtTimeRange(event.startTime, event.endTime),
    type?.name,
    module?.name,
    event.location,
  ].filter(Boolean).join(', ');

  return html`
    <button type="button" class="tg-event ${isPast ? 'is-past' : ''} ${isClass(event) ? '' : 'tg-event--self'}"
      data-event-id="${event.id}" data-date="${occ.date}" data-start="${occ.startMin}" data-end="${occ.endMin}"
      style="--ev: ${eventColour(event)}; --start: ${occ.startMin}; --duration: ${occ.endMin - occ.startMin}; --col: ${place.col}; --cols: ${place.cols}"
      aria-label="${label}"
      data-tooltip="${[event.title, fmtTimeRange(event.startTime, event.endTime), meta].filter(Boolean).join('\n')}" data-tooltip-mode="truncated" data-tooltip-deep>
      <span class="tg-event__body">
        <span class="tg-event__title" data-tooltip-part>${event.title}</span>
        <span class="tg-event__time" data-tooltip-part>${fmtTimeRange(event.startTime, event.endTime)}</span>
        ${meta && html`<span class="tg-event__meta" data-tooltip-part>${meta}</span>`}
      </span>
      <span class="tg-event__resize" aria-hidden="true"></span>
    </button>`;
}

function renderColumn(date, occurrences, context) {
  const placement = layoutOverlaps(occurrences);
  const isToday = date === context.today;
  const day = weekdayIndex(date);
  const showNow = isToday && context.now >= context.range.start && context.now <= context.range.end;
  return html`
    <div class="tg-col ${isToday ? 'is-today' : ''} ${day === 0 || day === 6 ? 'is-weekend' : ''}" data-date="${date}">
      ${occurrences.map((occ) => renderEvent(occ, placement.get(occ.key), context))}
      ${showNow && html`<div class="tg-now" style="--now: ${context.now}" data-now-line aria-hidden="true"></div>`}
    </div>`;
}

/**
 * @param {object} options
 * @param {string[]} options.days ISO dates, one column each.
 * @param {object[]} options.occurrences From expandOccurrences.
 * @param {(date: string) => *} [options.allDay] Markup for the all-day lane; omit for no lane.
 * @param {boolean} [options.dayLinks] Make day headers buttons (data-goto-date).
 */
export function renderTimeGrid({ days, occurrences, allDay = null, dayLinks = false, hourHeight = null, compact = false }) {
  const { settings } = getState();
  const range = visibleRange(occurrences, settings);
  const today = todayISO();
  const now = nowMinutes();
  const lineInterval = Math.max(settings.timeInterval, MIN_LINE_INTERVAL);
  const hours = [];
  for (let minute = range.start; minute < range.end; minute += 60) hours.push(minute);
  const byDate = groupBy(occurrences, (occ) => occ.date);
  const context = { today, now, range };

  const dayHead = (date) => {
    const content = html`
      <span class="timegrid__dayname">${formatDate(date, { weekday: 'short' })}</span>
      <span class="timegrid__daynum">${Number(date.slice(8))}</span>`;
    const classes = `timegrid__dayhead ${date === today ? 'is-today' : ''}`;
    const label = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
    return dayLinks
      ? html`<button type="button" class="${classes}" data-goto-date="${date}" aria-label="View ${label}">${content}</button>`
      : html`<div class="${classes}" aria-label="${label}">${content}</div>`;
  };

  return html`
    <div class="timegrid ${compact ? 'timegrid--fit' : ''}" style="--days: ${days.length}; --range-start: ${range.start}; --range-end: ${range.end}; --line-interval: ${lineInterval}${hourHeight ? `; --hour-height: ${hourHeight}px` : ''}"
      data-range-start="${range.start}" data-range-end="${range.end}" data-snap="${settings.timeInterval}">
      <div class="timegrid__scroll" data-scroll-key="timegrid">
        <div class="timegrid__inner">
          <div class="timegrid__head">
            <div class="timegrid__corner"></div>
            ${days.map(dayHead)}
            ${allDay && html`
              <div class="timegrid__corner timegrid__allday-label">All day</div>
              ${days.map((date) => html`<div class="timegrid__allday">${allDay(date)}</div>`)}`}
          </div>
          <div class="timegrid__body">
            <div class="timegrid__gutter" aria-hidden="true">
              ${hours.map((minute) => html`<span class="timegrid__hour ${minute === range.start ? 'timegrid__hour--first' : ''}" style="--m: ${minute}">${fmtMinutes(minute)}</span>`)}
            </div>
            ${days.map((date) => renderColumn(date, byDate.get(date) || [], context))}
          </div>
        </div>
      </div>
    </div>`;
}

/**
 * Scrolls the grid so the relevant hours are in view: the current time when
 * `preferNow` and today is visible, otherwise the earliest event.
 */
export function scrollToWorkingHours(root, { preferNow = true } = {}) {
  const grid = root.querySelector('.timegrid');
  if (!grid) return;
  const scroller = grid.querySelector('.timegrid__scroll');
  const body = grid.querySelector('.timegrid__body');
  const rangeStart = Number(grid.dataset.rangeStart);
  const minuteHeight = body.offsetHeight / (Number(grid.dataset.rangeEnd) - rangeStart);
  const firstEvent = Math.min(...[...grid.querySelectorAll('.tg-event')].map((el) => Number(el.dataset.start)));
  const nowLine = grid.querySelector('[data-now-line]');
  let target = rangeStart;
  if (preferNow && nowLine) target = nowMinutes() - 90;
  else if (Number.isFinite(firstEvent)) target = firstEvent - 30;
  scroller.scrollTop = Math.max(0, (target - rangeStart) * minuteHeight);
}

/**
 * Picks an hour height that fits the whole visible range into the space
 * available, within readable limits. Applies it and returns it (or null).
 */
export function fitHourHeight(root, { min = MIN_FIT_HOUR_PX, max = MAX_FIT_HOUR_PX } = {}) {
  const grid = root.querySelector('.timegrid');
  if (!grid) return null;
  const scroller = grid.querySelector('.timegrid__scroll');
  const head = grid.querySelector('.timegrid__head');
  const hours = (Number(grid.dataset.rangeEnd) - Number(grid.dataset.rangeStart)) / 60;
  const available = scroller.clientHeight - head.offsetHeight - 1;
  if (available <= 0 || hours <= 0) return null;
  const height = clamp(Math.floor(available / hours), min, max);
  grid.style.setProperty('--hour-height', `${height}px`);
  return height;
}

/** Moves the "now" line without re-rendering. */
export function updateNowLines(root) {
  const minute = nowMinutes();
  root.querySelectorAll('[data-now-line]').forEach((line) => line.style.setProperty('--now', minute));
}

function metricsFor(grid) {
  const body = grid.querySelector('.timegrid__body');
  const rangeStart = Number(grid.dataset.rangeStart);
  const rangeEnd = Number(grid.dataset.rangeEnd);
  return {
    body,
    rangeStart,
    rangeEnd,
    snap: Number(grid.dataset.snap) || 15,
    minuteHeight: body.getBoundingClientRect().height / (rangeEnd - rangeStart),
  };
}

function minuteAt(metrics, clientY) {
  return metrics.rangeStart + (clientY - metrics.body.getBoundingClientRect().top) / metrics.minuteHeight;
}

function columnAt(columns, clientX) {
  return columns.find((col) => {
    const rect = col.getBoundingClientRect();
    return clientX >= rect.left && clientX < rect.right;
  });
}

function autoScroll(scroller, clientY) {
  const rect = scroller.getBoundingClientRect();
  if (clientY < rect.top + AUTOSCROLL_EDGE_PX) scroller.scrollTop -= AUTOSCROLL_STEP_PX;
  else if (clientY > rect.bottom - AUTOSCROLL_EDGE_PX) scroller.scrollTop += AUTOSCROLL_STEP_PX;
}

/**
 * Wires click, click-to-create, and mouse drag (move/resize) behaviour.
 * Touch input only taps (opens events) so that scrolling stays natural.
 *
 * @param {HTMLElement} root A stable ancestor that survives re-renders.
 * @param {object} handlers
 * @param {(eventId: string, date: string) => void} handlers.onOpen
 * @param {(slot: {date: string, startMin: number}) => void} [handlers.onCreate]
 * @param {(change: {eventId, fromDate, date, startMin, endMin}) => void} [handlers.onMove]
 * @param {() => void} handlers.refresh Re-render (used to reset a cancelled drag).
 */
export function attachTimeGrid(root, { onOpen, onCreate, onMove, refresh }) {
  let drag = null;
  let suppressClickUntil = 0;
  let hint = null;

  const hideHint = () => {
    hint?.remove();
    hint = null;
  };

  const showHint = (col, clientY) => {
    const metrics = metricsFor(col.closest('.timegrid'));
    const step = Math.max(metrics.snap, MIN_LINE_INTERVAL);
    const minute = clamp(Math.floor(minuteAt(metrics, clientY) / step) * step, metrics.rangeStart, metrics.rangeEnd - step);
    if (!hint) {
      hint = document.createElement('div');
      hint.className = 'tg-slot-hint';
      hint.setAttribute('aria-hidden', 'true');
    }
    if (hint.parentElement !== col) col.append(hint);
    hint.style.setProperty('--start', minute);
    hint.style.setProperty('--duration', Math.min(SLOT_HINT_MINUTES, metrics.rangeEnd - minute));
    hint.textContent = `+ ${fmtMinutes(minute)}`;
  };

  const endDrag = (commit) => {
    const current = drag;
    drag = null;
    root.classList.remove('is-dragging-event');
    if (!current?.started) return;
    if (root.hasPointerCapture?.(current.pointerId)) root.releasePointerCapture(current.pointerId);
    suppressClickUntil = performance.now() + CLICK_SUPPRESS_MS;
    const changed = current.newStart !== current.origStart
      || current.newEnd !== current.origEnd
      || current.newDate !== current.origDate;
    if (commit && changed && onMove) {
      onMove({
        eventId: current.el.dataset.eventId,
        fromDate: current.origDate,
        date: current.newDate,
        startMin: current.newStart,
        endMin: current.newEnd,
      });
    } else {
      refresh();
    }
  };

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || event.pointerType === 'touch' || !onMove) return;
    const el = event.target.closest('.tg-event');
    if (!el || !root.contains(el)) return;
    const grid = el.closest('.timegrid');
    const metrics = metricsFor(grid);
    drag = {
      el,
      metrics,
      pointerId: event.pointerId,
      mode: event.target.closest('.tg-event__resize') ? 'resize' : 'move',
      startX: event.clientX,
      startY: event.clientY,
      startMinute: minuteAt(metrics, event.clientY),
      origStart: Number(el.dataset.start),
      origEnd: Number(el.dataset.end),
      origDate: el.dataset.date,
      newStart: Number(el.dataset.start),
      newEnd: Number(el.dataset.end),
      newDate: el.dataset.date,
      columns: [...grid.querySelectorAll('.tg-col')],
      scroller: grid.querySelector('.timegrid__scroll'),
      started: false,
    };
  });

  root.addEventListener('pointermove', (event) => {
    if (!drag) {
      const col = event.pointerType === 'mouse' && onCreate && !event.target.closest('.tg-event') && event.target.closest('.tg-col');
      if (col && root.contains(col)) showHint(col, event.clientY);
      else hideHint();
      return;
    }
    if (event.pointerId !== drag.pointerId) return;
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < DRAG_THRESHOLD_PX) return;
      drag.started = true;
      hideHint();
      root.setPointerCapture(event.pointerId);
      root.classList.add('is-dragging-event');
      drag.el.classList.add('is-dragging');
    }

    autoScroll(drag.scroller, event.clientY);
    const { metrics } = drag;
    const delta = Math.round((minuteAt(metrics, event.clientY) - drag.startMinute) / metrics.snap) * metrics.snap;

    if (drag.mode === 'move') {
      const duration = drag.origEnd - drag.origStart;
      drag.newStart = clamp(drag.origStart + delta, metrics.rangeStart, metrics.rangeEnd - duration);
      drag.newEnd = drag.newStart + duration;
      const col = columnAt(drag.columns, event.clientX);
      if (col && col !== drag.el.parentElement) col.append(drag.el);
      drag.newDate = drag.el.parentElement.dataset.date;
    } else {
      const minDuration = Math.max(5, Math.min(metrics.snap, drag.origEnd - drag.origStart));
      drag.newEnd = clamp(drag.origEnd + delta, drag.origStart + minDuration, metrics.rangeEnd);
    }

    const { style } = drag.el;
    style.setProperty('--start', drag.newStart);
    style.setProperty('--duration', drag.newEnd - drag.newStart);
    style.setProperty('--col', 0);
    style.setProperty('--cols', 1);
    const timeLabel = drag.el.querySelector('.tg-event__time');
    if (timeLabel) timeLabel.textContent = `${fmtMinutes(drag.newStart)} – ${fmtMinutes(drag.newEnd)}`;
  });

  root.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.pointerId) endDrag(true);
  });
  root.addEventListener('pointercancel', () => drag && endDrag(false));
  root.addEventListener('pointerleave', hideHint);
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag?.started) {
      event.preventDefault();
      endDrag(false);
    }
  });

  root.addEventListener('click', (event) => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const el = event.target.closest('.tg-event');
    if (el && root.contains(el)) {
      onOpen(el.dataset.eventId, el.dataset.date);
      return;
    }
    const col = event.target.closest('.tg-col');
    if (col && root.contains(col) && onCreate) {
      const metrics = metricsFor(col.closest('.timegrid'));
      const step = Math.max(metrics.snap, MIN_LINE_INTERVAL);
      const startMin = clamp(Math.floor(minuteAt(metrics, event.clientY) / step) * step, metrics.rangeStart, metrics.rangeEnd - step);
      hideHint();
      onCreate({ date: col.dataset.date, startMin });
    }
  }, true);
}
