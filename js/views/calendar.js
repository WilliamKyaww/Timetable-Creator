// Calendar with month, week and day views. Shows personal events, tasks with
// due dates and assignment deadlines together. Classes, study and wellbeing
// sessions are left out: they repeat every week and already fill the timetable.

import { fmtMinutes, fmtTime, fmtTimeRange } from '../core/format.js';
import { CLASS_GROUP, EVENT_TYPE_GROUPS } from '../core/schema.js';
import { getState } from '../core/store.js';
import { getPref, setPref } from '../core/ui-prefs.js';
import {
  addDays, addMonths, formatDate, isSameMonth, minutesToTime, monthMatrix, orderedWeekdays, todayISO,
  weekDates, WEEKDAY_KEYS,
} from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { groupBy } from '../lib/utils.js';
import { openEventDetails } from '../components/event-details.js';
import { saveMove } from '../components/event-move.js';
import { bindTaskActions } from '../components/task-actions.js';
import { renderTaskRow } from '../components/task-card.js';
import {
  attachTimeGrid, renderTimeGrid, scrollToWorkingHours, updateNowLines,
} from '../components/time-grid.js';
import { openEventForm } from '../forms/event-form.js';
import { openTaskForm } from '../forms/task-form.js';
import { eventColour, eventGroup, groupsInUse } from '../models/events.js';
import { getModule, getModules, moduleLabel } from '../models/modules.js';
import { expandOccurrences } from '../models/occurrences.js';
import { getDayNote } from '../models/planner.js';
import { compareByUrgency, isDone, tasksOnActiveBoards } from '../models/tasks.js';
import { options } from '../ui/forms.js';
import { icon } from '../ui/icons.js';

const MODES = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'day', label: 'Day' },
];
// Categories that belong on the timetable and never appear on the calendar.
const TIMETABLE_GROUPS = new Set([CLASS_GROUP, 'study', 'wellbeing']);
const isTimetableGroup = (id) => TIMETABLE_GROUPS.has(id);
// The other event categories, plus tasks and deadlines, can each be shown or hidden.
const TASK_SOURCES = [
  { id: 'tasks', label: 'Tasks', icon: 'check-circle', hint: 'Tasks with a due date' },
  { id: 'deadlines', label: 'Deadlines', icon: 'flag', hint: 'Assignment deadlines' },
];
const ALL_SOURCES = [
  ...EVENT_TYPE_GROUPS.map((group) => group.id).filter((id) => !isTimetableGroup(id)),
  ...TASK_SOURCES.map((source) => source.id),
];

const DEFAULT_MONTH_CAPACITY = 3;
const COMPACT_QUERY = window.matchMedia('(max-width: 640px)');

let el = null;
let resizeObserver = null;
// How many items fit in a month cell; measured from the rendered grid so the
// whole month fits on screen whatever its height.
let monthCapacity = DEFAULT_MONTH_CAPACITY;
let cursor = todayISO();
let renderedDay = null;
let mode = getPref('calendar.mode', 'month');
const filters = {
  sources: new Set(getPref('calendar.show', ALL_SOURCES).filter((id) => ALL_SOURCES.includes(id))),
  moduleId: getPref('calendar.moduleId', ''),
  typeId: getPref('calendar.typeId', ''),
};

function saveFilters() {
  setPref('calendar.show', [...filters.sources]);
  setPref('calendar.moduleId', filters.moduleId);
  setPref('calendar.typeId', filters.typeId);
}

function eventMatches(event) {
  // Timetable categories are never in `sources`, so their events never show.
  if (!filters.sources.has(eventGroup(event))) return false;
  if (filters.moduleId && event.moduleId !== filters.moduleId) return false;
  if (filters.typeId && event.typeId !== filters.typeId) return false;
  return true;
}

function taskMatches(task) {
  if (!task.dueDate) return false;
  const source = task.kind === 'assignment' ? 'deadlines' : 'tasks';
  if (!filters.sources.has(source)) return false;
  if (filters.moduleId && task.moduleId !== filters.moduleId) return false;
  // Event-type filtering applies to events only; hide tasks so the view focuses on that type.
  return !filters.typeId;
}

function collect(from, to) {
  const state = getState();
  const occurrences = expandOccurrences(state.events.filter(eventMatches), from, to);
  const tasks = tasksOnActiveBoards(state).filter((task) => taskMatches(task) && task.dueDate >= from && task.dueDate <= to);
  return { occurrences, tasksByDate: groupBy(tasks.sort(compareByUrgency), (task) => task.dueDate) };
}

function taskColour(task) {
  return getModule(task.moduleId)?.colour || 'var(--accent)';
}

function taskChip(task, className) {
  const done = isDone(task);
  const kindIcon = task.kind === 'assignment' ? 'flag' : done ? 'check-circle' : 'circle';
  const label = `${task.kind === 'assignment' ? 'Deadline' : 'Task'}: ${task.title}${done ? ' (done)' : ''}`;
  return html`
    <button type="button" class="${className} ${className}--task ${done ? 'is-done' : ''} ${task.kind === 'assignment' ? `${className}--deadline` : ''}"
      style="--ev: ${taskColour(task)}" data-open-task="${task.id}" aria-label="${label}">
      ${icon(kindIcon)}<span>${task.title}</span>
    </button>`;
}

// Month view ---------------------------------------------------------------

function renderMonth() {
  const { settings } = getState();
  const weeks = monthMatrix(cursor, settings.weekStartsOn);
  const { occurrences, tasksByDate } = collect(weeks[0][0], weeks[weeks.length - 1][6]);
  const occByDate = groupBy(occurrences, (occ) => occ.date);
  const today = todayISO();
  const maxItems = monthCapacity;

  const cell = (date) => {
    const tasks = tasksByDate.get(date) || [];
    const occs = occByDate.get(date) || [];
    const items = [
      ...tasks.filter((task) => task.kind === 'assignment').map((task) => taskChip(task, 'month-item')),
      ...occs.map((occ) => html`
        <button type="button" class="month-item month-item--event" style="--ev: ${eventColour(occ.event)}"
          data-open-event="${occ.event.id}" data-date="${date}"
          aria-label="${occ.event.title}, ${fmtTime(occ.event.startTime)}"
          data-tooltip="${occ.event.title}\n${fmtTimeRange(occ.event.startTime, occ.event.endTime)}" data-tooltip-mode="truncated">
          <span class="month-item__time">${fmtTime(occ.event.startTime)}</span><span data-tooltip-label>${occ.event.title}</span>
        </button>`),
      ...tasks.filter((task) => task.kind !== 'assignment').map((task) => taskChip(task, 'month-item')),
    ];
    const hidden = items.length - maxItems;
    const label = formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' });
    return html`
      <div class="month__cell ${date === today ? 'is-today' : ''} ${isSameMonth(date, cursor) ? '' : 'is-outside'}">
        <div class="month__cell-head">
          <button type="button" class="month__date" data-goto-date="${date}"
            aria-label="${label}${items.length ? `, ${items.length} ${items.length === 1 ? 'item' : 'items'}` : ''}">${Number(date.slice(8))}</button>
          <button type="button" class="icon-btn icon-btn--xs month__add" data-create-date="${date}" aria-label="Add event on ${label}">${icon('plus')}</button>
        </div>
        <div class="month__items">
          ${items.slice(0, hidden > 0 ? maxItems - 1 : maxItems)}
          ${hidden > 0 && html`<button type="button" class="month__more" data-goto-date="${date}">+${hidden + 1} more</button>`}
        </div>
      </div>`;
  };

  return html`
    <div class="month" style="--weeks: ${weeks.length}">
      <div class="month__weekdays" aria-hidden="true">
        ${orderedWeekdays(settings.weekStartsOn).map((index) => html`<div class="month__weekday">${WEEKDAY_KEYS[index].slice(0, 3)}</div>`)}
      </div>
      <div class="month__grid">${weeks.flat().map(cell)}</div>
    </div>`;
}

// Week and day views ---------------------------------------------------------

function allDayLane(tasksByDate) {
  return (date) => (tasksByDate.get(date) || []).map((task) => taskChip(task, 'allday-item'));
}

function renderWeek() {
  const days = weekDates(cursor, getState().settings.weekStartsOn);
  const { occurrences, tasksByDate } = collect(days[0], days[6]);
  return renderTimeGrid({ days, occurrences, allDay: allDayLane(tasksByDate), dayLinks: true });
}

function renderDay() {
  const { occurrences, tasksByDate } = collect(cursor, cursor);
  const state = getState();
  const tasks = tasksOnActiveBoards(state)
    .filter((task) => !isDone(task) && (task.dueDate === cursor || task.plannedDate === cursor))
    .sort(compareByUrgency);
  const note = getDayNote(cursor);
  return html`
    <div class="calendar-day">
      ${renderTimeGrid({ days: [cursor], occurrences, allDay: allDayLane(tasksByDate) })}
      <aside class="calendar-day__side card" aria-label="Day summary">
        <div class="card__header"><h3 class="card__title">${icon('list')}Agenda</h3></div>
        <div class="card__body">
          ${occurrences.length
            ? html`<ul role="list" class="agenda">${occurrences.map((occ) => html`
                <li><button type="button" class="agenda__item" data-open-event="${occ.event.id}" data-date="${occ.date}" style="--bar: ${eventColour(occ.event)}">
                  <span class="colour-bar"></span>
                  <span class="agenda__time">${fmtMinutes(occ.startMin)}<small>${fmtMinutes(occ.endMin)}</small></span>
                  <span class="agenda__text"><strong>${occ.event.title}</strong>${occ.event.location && html`<small>${occ.event.location}</small>`}</span>
                </button></li>`)}</ul>`
            : html`<p class="muted-text">Nothing scheduled.</p>`}
        </div>
        <div class="card__header"><h3 class="card__title">${icon('check-circle')}Tasks</h3></div>
        <div class="card__body">
          ${tasks.length
            ? html`<ul role="list" class="task-rows">${tasks.map((task) => renderTaskRow(task))}</ul>`
            : html`<p class="muted-text">No tasks due or planned.</p>`}
        </div>
        ${note && html`
          <div class="card__header"><h3 class="card__title">${icon('sticky')}Planner note</h3></div>
          <div class="card__body"><p class="detail__notes">${note}</p></div>`}
      </aside>
    </div>`;
}

// Shell ------------------------------------------------------------------------

function periodLabel() {
  if (mode === 'month') return formatDate(cursor, { month: 'long', year: 'numeric' });
  if (mode === 'day') return formatDate(cursor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const days = weekDates(cursor, getState().settings.weekStartsOn);
  const sameMonth = isSameMonth(days[0], days[6]);
  return `${formatDate(days[0], sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} – ${formatDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function render() {
  if (!el) return;
  const state = getState();
  if (filters.moduleId && !state.modules.some((module) => module.id === filters.moduleId)) filters.moduleId = '';
  // Types in timetable categories have nothing to show here.
  const calendarTypes = state.eventTypes.filter((type) => !isTimetableGroup(type.group));
  if (filters.typeId && !calendarTypes.some((type) => type.id === filters.typeId)) filters.typeId = '';
  const usedTypeIds = new Set(state.events.map((event) => event.typeId));
  const types = calendarTypes.filter((type) => usedTypeIds.has(type.id) || type.id === filters.typeId);
  renderedDay = todayISO();
  const body = mode === 'month' ? renderMonth() : mode === 'week' ? renderWeek() : renderDay();

  renderPreservingFocus(el, html`
    <header class="calendar-bar">
      <div class="toolbar__group">
        <button type="button" class="icon-btn icon-btn--bordered" data-action="prev" aria-label="Previous ${mode}" title="Previous (←)">${icon('chevron-left')}</button>
        <button type="button" class="btn btn--secondary" data-action="today" title="Today (T)">Today</button>
        <button type="button" class="icon-btn icon-btn--bordered" data-action="next" aria-label="Next ${mode}" title="Next (→)">${icon('chevron-right')}</button>
      </div>
      <h1 class="calendar-bar__title" tabindex="-1" aria-live="polite"><span class="sr-only">Calendar: </span>${periodLabel()}</h1>
      <span class="toolbar__spacer"></span>
      <div class="segmented" role="group" aria-label="Calendar view">
        ${MODES.map((item) => html`<button type="button" data-mode="${item.id}" aria-pressed="${String(item.id === mode)}">${item.label}</button>`)}
      </div>
      <div class="calendar-bar__actions">
        <button type="button" class="btn btn--secondary" data-action="add-task">${icon('flag')}Deadline</button>
        <button type="button" class="btn btn--primary" data-action="add-event">${icon('plus')}New event</button>
      </div>
    </header>

    <div class="toolbar calendar-filters" aria-label="Calendar filters">
      <div class="chip-row" role="group" aria-label="Show">
        ${[...groupsInUse(state).filter((group) => !isTimetableGroup(group.id)), ...TASK_SOURCES].map((source) => html`
          <button type="button" class="chip" data-source="${source.id}" aria-pressed="${String(filters.sources.has(source.id))}" title="${source.hint}">${icon(source.icon)}${source.label}</button>`)}
      </div>
      <span class="toolbar__spacer"></span>
      <label class="sr-only" for="cal-module">Filter by module</label>
      <select class="select select--sm select--inline" id="cal-module" data-filter="moduleId">
        <option value="">All modules</option>
        ${options(getModules().map((module) => ({ id: module.id, label: moduleLabel(module) })), filters.moduleId)}
      </select>
      <label class="sr-only" for="cal-type">Filter by event type</label>
      <select class="select select--sm select--inline" id="cal-type" data-filter="typeId">
        <option value="">All event types</option>
        ${options(types.map((type) => ({ id: type.id, label: type.name })), filters.typeId)}
      </select>
    </div>

    <div class="calendar-body calendar-body--${mode}">${body}</div>
  `.toString());
  if (mode === 'month') fitMonth();
}

/** Re-renders once if the number of items that fit in a month cell has changed. */
function fitMonth() {
  const capacity = measureMonthCapacity();
  if (capacity !== monthCapacity) {
    monthCapacity = capacity;
    render();
  }
}

function measureMonthCapacity() {
  const grid = el?.querySelector('.month');
  const items = grid?.querySelector('.month__items');
  // On phones the rows grow with their content, so a fixed count is used.
  if (!items || COMPACT_QUERY.matches) return DEFAULT_MONTH_CAPACITY;
  const style = getComputedStyle(grid);
  const itemHeight = parseFloat(style.getPropertyValue('--month-item-h')) || 20;
  const gap = parseFloat(style.getPropertyValue('--month-item-gap')) || 0;
  return Math.max(1, Math.floor((items.clientHeight + gap) / (itemHeight + gap)));
}

function setMode(next) {
  if (!MODES.some((item) => item.id === next)) return;
  mode = next;
  setPref('calendar.mode', mode);
  render();
  if (mode !== 'month') scrollToWorkingHours(el);
}

function step(direction) {
  if (mode === 'month') cursor = addMonths(cursor, direction);
  else cursor = addDays(cursor, direction * (mode === 'week' ? 7 : 1));
  render();
}

function createEventOn(date, startMin) {
  const defaults = { category: 'personal', repeat: 'none', date, referenceDate: date };
  if (startMin !== undefined) defaults.startTime = minutesToTime(startMin);
  openEventForm({ defaults });
}

function handleClick(event) {
  const target = event.target;
  const openEvent = target.closest('[data-open-event]');
  if (openEvent) {
    openEventDetails(openEvent.dataset.openEvent, { date: openEvent.dataset.date });
    return;
  }
  const gotoDate = target.closest('[data-goto-date]');
  if (gotoDate) {
    cursor = gotoDate.dataset.gotoDate;
    setMode('day');
    return;
  }
  const createDate = target.closest('[data-create-date]');
  if (createDate) {
    createEventOn(createDate.dataset.createDate);
    return;
  }
  const modeButton = target.closest('[data-mode]');
  if (modeButton) {
    setMode(modeButton.dataset.mode);
    return;
  }
  const source = target.closest('[data-source]');
  if (source) {
    const id = source.dataset.source;
    if (filters.sources.has(id)) filters.sources.delete(id);
    else filters.sources.add(id);
    saveFilters();
    render();
    return;
  }
  const action = target.closest('[data-action]')?.dataset.action;
  if (action === 'prev') step(-1);
  else if (action === 'next') step(1);
  else if (action === 'today') {
    cursor = todayISO();
    render();
    if (mode !== 'month') scrollToWorkingHours(el);
  } else if (action === 'add-event') createEventOn(mode === 'month' ? todayISO() : cursor);
  else if (action === 'add-task') openTaskForm({ defaults: { kind: 'assignment', priority: 'high', dueDate: mode === 'day' ? cursor : null } });
}

function handleChange(event) {
  const key = event.target.dataset.filter;
  if (!key) return;
  filters[key] = event.target.value;
  saveFilters();
  render();
}

export default {
  title: 'Calendar',

  mount(container) {
    el = document.createElement('div');
    el.className = 'view view--fill calendar-view';
    container.append(el);
    el.addEventListener('click', handleClick);
    el.addEventListener('change', handleChange);
    bindTaskActions(el);
    attachTimeGrid(el, {
      onOpen: (eventId, date) => openEventDetails(eventId, { date }),
      onCreate: ({ date, startMin }) => createEventOn(date, startMin),
      onMove: saveMove,
      refresh: render,
    });
    render();
    if (mode !== 'month') scrollToWorkingHours(el);
    resizeObserver = new ResizeObserver(() => {
      if (el && mode === 'month') fitMonth();
    });
    resizeObserver.observe(el);
  },

  render,

  unmount() {
    resizeObserver?.disconnect();
    resizeObserver = null;
    el = null;
  },

  tick() {
    if (!el) return;
    if (renderedDay !== todayISO()) render();
    else updateNowLines(el);
  },

  onKey(event) {
    const key = event.key.toLowerCase();
    if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === 'ArrowRight') step(1);
    else if (key === 't') {
      cursor = todayISO();
      render();
    } else if (key === 'm') setMode('month');
    else if (key === 'w') setMode('week');
    else if (key === 'd') setMode('day');
    else return false;
    return true;
  },
};
