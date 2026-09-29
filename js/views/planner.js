// Weekly planner: goals for the week, unplanned tasks, and a card per day with
// its classes, planned tasks and a free-text note.

import { fmtMinutes } from '../core/format.js';
import { getState } from '../core/store.js';
import {
  addDays, formatDate, startOfWeek, todayISO, weekDates,
} from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { createSortable } from '../lib/sortable.js';
import { debounce, pluralise } from '../lib/utils.js';
import { openEventDetails } from '../components/event-details.js';
import { bindTaskActions } from '../components/task-actions.js';
import { renderTaskRow } from '../components/task-card.js';
import { teachingWeekBadge } from '../components/week-badge.js';
import { eventColour } from '../models/events.js';
import { expandOccurrences } from '../models/occurrences.js';
import {
  addWeekGoal, getDayNote, getWeekGoals, removeWeekGoal, setDayNote, toggleWeekGoal, weekKey,
} from '../models/planner.js';
import { compareByUrgency, createTask, getTask, isDone, updateTask } from '../models/tasks.js';
import { icon } from '../ui/icons.js';
import { openMenu } from '../ui/menu.js';
import { toast } from '../ui/toast.js';

const BACKLOG_LIMIT = 8;
const NOTE_SAVE_DELAY_MS = 500;

let el = null;
let scroller = null;
let sortable = null;
let weekStart = null;
let renderedDay = null;
let showFullBacklog = false;
const pendingNotes = new Map();

const saveNotes = debounce(() => {
  for (const [date, text] of pendingNotes) setDayNote(date, text);
  pendingNotes.clear();
}, NOTE_SAVE_DELAY_MS);

function dayLabel(date) {
  return formatDate(date, { weekday: 'long' });
}

function renderGoals(key) {
  const goals = getWeekGoals(key);
  const done = goals.filter((goal) => goal.done).length;
  return html`
    <section class="card planner-goals" aria-labelledby="planner-goals-title">
      <div class="card__header">
        <h2 class="card__title" id="planner-goals-title">${icon('target')}Week focus</h2>
        ${goals.length > 0 && html`<span class="card__subtitle tabular">${done}/${goals.length} done</span>`}
      </div>
      <div class="card__body">
        ${goals.length > 0 && html`
          <div class="progress progress--success planner-goals__progress"><div class="progress__bar" style="--value: ${Math.round((done / goals.length) * 100)}"></div></div>
          <ul role="list" class="goal-list">
            ${goals.map((goal) => html`
              <li class="goal ${goal.done ? 'is-done' : ''}">
                <label class="check-label">
                  <input type="checkbox" class="checkbox checkbox--success" data-goal-toggle="${goal.id}" ${goal.done ? 'checked' : ''}>
                  <span>${goal.title}</span>
                </label>
                <button type="button" class="icon-btn icon-btn--xs goal__remove" data-goal-remove="${goal.id}" aria-label="Remove goal ${goal.title}">${icon('x')}</button>
              </li>`)}
          </ul>`}
        <form class="inline-add" data-goal-form>
          ${icon('plus')}
          <label class="sr-only" for="planner-goal-input">New goal for this week</label>
          <input class="input input--bare input--sm" id="planner-goal-input" name="goal" placeholder="${goals.length ? 'Add another goal…' : 'What do you want to achieve this week?'}" autocomplete="off">
        </form>
      </div>
    </section>`;
}

function renderBacklog() {
  const tasks = getState().tasks
    .filter((task) => !isDone(task) && !task.plannedDate)
    .sort(compareByUrgency);
  const visible = showFullBacklog ? tasks : tasks.slice(0, BACKLOG_LIMIT);
  return html`
    <section class="card planner-backlog" aria-labelledby="planner-backlog-title">
      <div class="card__header">
        <h2 class="card__title" id="planner-backlog-title">${icon('inbox')}Unplanned tasks</h2>
        <span class="card__subtitle">Drag onto a day, or use Plan</span>
      </div>
      <div class="card__body">
        <ul role="list" class="task-rows planner-zone planner-zone--backlog" data-plan-zone data-date="">
          ${visible.map((task) => html`
            <li class="task-row" data-drag-id="${task.id}">
              <span class="task-row__grip" aria-hidden="true">${icon('grip')}</span>
              <div class="task-row__main">
                <button type="button" class="task-row__title" data-open-task="${task.id}">${task.title}</button>
              </div>
              <button type="button" class="btn btn--sm btn--ghost" data-plan-menu="${task.id}" aria-label="Plan “${task.title}” for a day">${icon('calendar')}Plan</button>
            </li>`)}
        </ul>
        ${!tasks.length && html`<p class="muted-text planner-backlog__empty">Every open task has a day. Nice.</p>`}
        ${tasks.length > visible.length && html`<button type="button" class="link-btn" data-action="show-backlog">Show ${tasks.length - visible.length} more</button>`}
      </div>
    </section>`;
}

function renderDay(date, occurrences, tasks) {
  const today = todayISO();
  const planned = tasks.filter((task) => task.plannedDate === date || task.dueDate === date);
  planned.sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || compareByUrgency(a, b));
  const done = planned.filter(isDone).length;
  const note = pendingNotes.has(date) ? pendingNotes.get(date) : getDayNote(date);
  const noteId = `day-note-${date}`;

  return html`
    <article class="day-card ${date === today ? 'is-today' : ''} ${date < today ? 'is-past' : ''}" aria-labelledby="day-${date}">
      <header class="day-card__header">
        <h3 class="day-card__title" id="day-${date}">${dayLabel(date)}</h3>
        <span class="day-card__date">${formatDate(date, { day: 'numeric', month: 'short' })}</span>
        ${date === today && html`<span class="badge badge--accent">Today</span>`}
        ${planned.length > 0 && html`<span class="day-card__count tabular" title="${done} of ${planned.length} tasks done">${done}/${planned.length}</span>`}
      </header>

      <section class="day-card__section">
        <h4 class="day-card__label">Classes & events</h4>
        ${occurrences.length
          ? html`<ul role="list" class="day-events">${occurrences.map((occ) => html`
              <li><button type="button" class="day-event" style="--bar: ${eventColour(occ.event)}" data-open-event="${occ.event.id}" data-date="${date}">
                <span class="colour-bar"></span>
                <span class="day-event__time tabular">${fmtMinutes(occ.startMin)}</span>
                <span class="day-event__title">${occ.event.title}</span>
              </button></li>`)}</ul>`
          : html`<p class="day-card__empty">No classes</p>`}
      </section>

      <section class="day-card__section">
        <h4 class="day-card__label">Tasks</h4>
        <ul role="list" class="task-rows planner-zone" data-plan-zone data-date="${date}">
          ${planned.map((task) => renderTaskRow(task, { draggable: true }))}
        </ul>
        <form class="inline-add" data-plan-form="${date}">
          ${icon('plus')}
          <label class="sr-only" for="plan-add-${date}">Add a task for ${dayLabel(date)}</label>
          <input class="input input--bare input--sm" id="plan-add-${date}" name="title" placeholder="Add to plan…" autocomplete="off">
        </form>
      </section>

      <section class="day-card__section day-card__section--notes">
        <label class="day-card__label" for="${noteId}">Notes</label>
        <textarea class="textarea day-card__notes" id="${noteId}" data-day-note="${date}" rows="2" placeholder="Reminders, ideas, questions for the lecturer…">${note}</textarea>
      </section>
    </article>`;
}

function render() {
  if (!el) return;
  const state = getState();
  const days = weekDates(weekStart, state.settings.weekStartsOn);
  const occurrences = expandOccurrences(state.events, days[0], days[6]);
  const key = weekKey(days[0]);
  const isCurrentWeek = days.includes(todayISO());
  const weekTasks = state.tasks.filter((task) => days.includes(task.plannedDate) || days.includes(task.dueDate));
  const weekDone = weekTasks.filter(isDone).length;
  renderedDay = todayISO();

  renderPreservingFocus(el, html`
    <div class="view-sticky" data-sticky>
      <header class="view-header planner-header">
        <div>
          <h1 class="view-header__title" tabindex="-1">Weekly Planner</h1>
          <p class="view-header__subtitle">What do you want to accomplish this week?
            ${weekTasks.length > 0 && html`<span class="muted-text"> · ${weekDone} of ${pluralise(weekTasks.length, 'task')} done</span>`}</p>
        </div>
        <div class="planner-header__nav">
          <h2 class="toolbar__title" aria-live="polite">${formatDate(days[0], { day: 'numeric', month: 'short' })} – ${formatDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}</h2>
          ${teachingWeekBadge(days)}
          <div class="toolbar__group">
            <button type="button" class="icon-btn icon-btn--bordered" data-action="prev" aria-label="Previous week" title="Previous week (←)">${icon('chevron-left')}</button>
            <button type="button" class="btn btn--secondary" data-action="today">${isCurrentWeek ? 'This week' : 'Go to this week'}</button>
            <button type="button" class="icon-btn icon-btn--bordered" data-action="next" aria-label="Next week" title="Next week (→)">${icon('chevron-right')}</button>
          </div>
        </div>
      </header>
    </div>

    <div class="planner-top">
      ${renderGoals(key)}
      ${renderBacklog()}
    </div>

    <div class="planner-days">
      ${days.map((date) => renderDay(date, occurrences.filter((occ) => occ.date === date), state.tasks))}
    </div>
  `.toString());
  updateStuck();
}

/** Adds a divider under the sticky header once the days scroll beneath it. */
function updateStuck() {
  el?.querySelector('[data-sticky]')?.classList.toggle('is-stuck', Boolean(scroller && scroller.scrollTop > 2));
}

function goToWeek(date) {
  saveNotes.flush();
  weekStart = startOfWeek(date, getState().settings.weekStartsOn);
  render();
}

function openPlanMenu(anchor, taskId) {
  const days = weekDates(weekStart, getState().settings.weekStartsOn);
  openMenu(anchor, [
    { heading: 'Plan for' },
    ...days.map((date) => ({
      label: `${dayLabel(date)} ${formatDate(date, { day: 'numeric', month: 'short' })}`,
      hint: date === todayISO() ? 'Today' : '',
      onSelect: () => {
        updateTask(taskId, { plannedDate: date });
        toast(`Planned for ${dayLabel(date)}`);
      },
    })),
  ], { label: 'Plan for a day' });
}

function handleClick(event) {
  const target = event.target;
  const openEvent = target.closest('[data-open-event]');
  if (openEvent) {
    openEventDetails(openEvent.dataset.openEvent, { date: openEvent.dataset.date });
    return;
  }
  const planMenu = target.closest('[data-plan-menu]');
  if (planMenu) {
    openPlanMenu(planMenu, planMenu.dataset.planMenu);
    return;
  }
  const removeGoal = target.closest('[data-goal-remove]');
  if (removeGoal) {
    removeWeekGoal(weekKey(weekStart), removeGoal.dataset.goalRemove);
    return;
  }
  const action = target.closest('[data-action]')?.dataset.action;
  if (action === 'prev') goToWeek(addDays(weekStart, -7));
  else if (action === 'next') goToWeek(addDays(weekStart, 7));
  else if (action === 'today') goToWeek(todayISO());
  else if (action === 'show-backlog') {
    showFullBacklog = true;
    render();
  }
}

function handleChange(event) {
  const goalId = event.target.dataset.goalToggle;
  if (goalId) toggleWeekGoal(weekKey(weekStart), goalId);
}

function handleInput(event) {
  const date = event.target.dataset.dayNote;
  if (!date) return;
  pendingNotes.set(date, event.target.value);
  saveNotes();
}

function handleSubmit(event) {
  const form = event.target;
  if (form.matches('[data-goal-form]')) {
    event.preventDefault();
    const input = form.elements.namedItem('goal');
    addWeekGoal(weekKey(weekStart), input.value);
    input.value = '';
  } else if (form.matches('[data-plan-form]')) {
    event.preventDefault();
    const input = form.elements.namedItem('title');
    const title = input.value.trim();
    if (!title) return;
    createTask({ title, plannedDate: form.dataset.planForm });
    input.value = '';
  }
}

function handleDrop({ id, zone }) {
  const task = getTask(id);
  const date = zone.dataset.date || null;
  if (!task || task.plannedDate === date) return;
  updateTask(id, { plannedDate: date });
  toast(date ? `Planned for ${dayLabel(date)}` : 'Moved back to unplanned tasks');
}

export default {
  title: 'Planner',

  mount(container) {
    scroller = container;
    scroller.addEventListener('scroll', updateStuck, { passive: true });
    el = document.createElement('div');
    el.className = 'view planner-view';
    container.append(el);
    weekStart = startOfWeek(todayISO(), getState().settings.weekStartsOn);
    el.addEventListener('click', handleClick);
    el.addEventListener('change', handleChange);
    el.addEventListener('input', handleInput);
    el.addEventListener('submit', handleSubmit);
    el.addEventListener('focusout', (event) => event.target.dataset.dayNote && saveNotes.flush());
    bindTaskActions(el);
    sortable = createSortable(el, { item: '.task-row[data-drag-id]', zone: '[data-plan-zone]', onDrop: handleDrop });
    render();
  },

  render,

  unmount() {
    scroller?.removeEventListener('scroll', updateStuck);
    scroller = null;
    saveNotes.flush();
    sortable?.destroy();
    sortable = null;
    el = null;
  },

  tick() {
    if (el && renderedDay !== todayISO()) render();
  },

  onKey(event) {
    if (event.key === 'ArrowLeft') goToWeek(addDays(weekStart, -7));
    else if (event.key === 'ArrowRight') goToWeek(addDays(weekStart, 7));
    else if (event.key === 't' || event.key === 'T') goToWeek(todayISO());
    else return false;
    return true;
  },
};
