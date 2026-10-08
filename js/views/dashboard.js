// Dashboard: "I open the app and immediately know what I need to do today."

import { fmtMinutes, fmtTimeRange } from '../core/format.js';
import { navigate } from '../core/router.js';
import { getState } from '../core/store.js';
import {
  addDays, formatDate, formatDuration, now, nowMinutes, relativeDayLabel, todayISO, weekDates,
} from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { groupBy, pluralise } from '../lib/utils.js';
import { openEventDetails } from '../components/event-details.js';
import { bindTaskActions } from '../components/task-actions.js';
import { renderTaskRow } from '../components/task-card.js';
import { layoutOverlaps, visibleRange } from '../components/time-grid.js';
import { eventColour, getEventType, isClass } from '../models/events.js';
import { expandOccurrences, upcomingOccurrences } from '../models/occurrences.js';
import {
  compareByUrgency, createTask, isDone, tasksOnActiveBoards, weekTaskStats,
} from '../models/tasks.js';
import { icon } from '../ui/icons.js';
import { runCreateAction } from '../ui/quick-add.js';
import { loadSampleData } from '../models/sample-data.js';
import { toast } from '../ui/toast.js';

const UPCOMING_TABS = [
  { id: 'deadlines', label: 'Deadlines' },
  { id: 'classes', label: 'Classes' },
  { id: 'tasks', label: 'Tasks' },
];
const UPCOMING_DEADLINE_DAYS = 30;
const UPCOMING_TASK_DAYS = 14;
const UPCOMING_LIMIT = 8;

let el = null;
let upcomingTab = 'deadlines';

function greeting(date) {
  const hour = date.getHours();
  if (hour < 5) return 'Working late';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function isUniversity(occ) {
  return isClass(occ.event);
}

function inMinutes(minutes) {
  if (minutes < 1) return 'now';
  if (minutes < 60) return `in ${minutes} min`;
  return `in ${formatDuration(minutes)}`;
}

/** Tasks still to do today: due or planned for today and not done (overdue ones are counted separately). */
function openTasksToday(today) {
  return tasksOnActiveBoards().filter((task) => !isDone(task) && (task.dueDate === today || task.plannedDate === today));
}

/** "You have 2 classes and no tasks remaining today", counting classes that haven't started yet. */
function remainingSummary(classes, tasks, overdue) {
  const count = (n, singular, plural) => (n ? pluralise(n, singular, plural) : `no ${plural}`);
  const items = classes || tasks
    ? `${count(classes, 'class', 'classes')} and ${count(tasks, 'task', 'tasks')}`
    : 'no classes or tasks';
  return html`You have ${items} remaining today${overdue ? html`, plus <a href="#/tasks" class="text-danger">${pluralise(overdue, 'overdue task')}</a>` : ''}.`;
}

/** "Cloud Computing lecture": the module (or event title) and the class type. */
function describeClass(event) {
  const module = event.moduleId && getState().modules.find((item) => item.id === event.moduleId);
  const name = module?.name || event.title;
  const typeName = getEventType(event.typeId).name;
  // Keep acronyms ("ABS Lab") as they are; otherwise "Lecture" reads as "lecture".
  const type = /[A-Z]{2}/.test(typeName) ? typeName : typeName.toLowerCase();
  return name.toLowerCase().includes(type.toLowerCase()) ? name : `${name} ${type}`;
}

/** The first class today that hasn't started yet. Later days are never considered. */
function nextClassLine(next) {
  if (!next) return '';
  return html`
    <p class="dash-hero__next">Your next class is <strong>${describeClass(next.event)}</strong>${next.event.location && ` at ${next.event.location}`}
      at <strong class="tabular">${fmtMinutes(next.startMin)}</strong>.</p>`;
}

// Cards -------------------------------------------------------------------------

function renderWelcome() {
  return html`
    <section class="card dash-welcome">
      <div class="dash-welcome__intro">
        <span class="empty__icon">${icon('sparkles')}</span>
        <div>
          <h2>Welcome to Temporal</h2>
          <p>Set up your term in three steps. Everything is stored privately on this computer.</p>
        </div>
      </div>
      <ol class="dash-welcome__steps">
        <li><button type="button" class="dash-step" data-create="module"><span class="dash-step__num">1</span><span><strong>Add your modules</strong><small>Algorithms, Cloud Computing…</small></span></button></li>
        <li><button type="button" class="dash-step" data-create="class"><span class="dash-step__num">2</span><span><strong>Add your classes</strong><small>Lectures, labs, workshops</small></span></button></li>
        <li><button type="button" class="dash-step" data-create="assignment"><span class="dash-step__num">3</span><span><strong>Add deadlines & tasks</strong><small>Coursework, reading, revision</small></span></button></li>
      </ol>
      <p class="dash-welcome__sample">Just exploring? <button type="button" class="link-btn" data-action="sample">Load sample data</button></p>
    </section>`;
}

function renderNextUp(todayOccs, upcoming, at) {
  const minute = nowMinutes(at);
  const today = todayISO();
  const current = todayOccs.find((occ) => isUniversity(occ) && occ.startMin <= minute && occ.endMin > minute);
  const next = upcoming.find((occ) => isUniversity(occ) && (occ.date > today || occ.startMin > minute));

  const body = next
    ? html`
      <button type="button" class="next-class" data-open-event="${next.event.id}" data-date="${next.date}" style="--ev: ${eventColour(next.event)}">
        <span class="next-class__when">
          ${next.date === today
            ? html`<span class="badge badge--accent">${icon('clock')}${inMinutes(next.startMin - minute)}</span>`
            : html`<span class="badge">${relativeDayLabel(next.date)}</span>`}
          <span class="tabular">${fmtTimeRange(next.event.startTime, next.event.endTime)}</span>
        </span>
        <span class="next-class__title">${next.event.title}</span>
        <span class="next-class__meta">
          <span>${getEventType(next.event.typeId).name}</span>
          ${next.event.location && html`<span>${icon('map-pin')}${next.event.location}</span>`}
          ${next.event.lecturer && html`<span>${icon('user')}${next.event.lecturer}</span>`}
        </span>
      </button>`
    : html`<div class="empty empty--compact"><div class="empty__icon">${icon('check-circle')}</div><p class="empty__title">No more classes this week</p></div>`;

  return html`
    <section class="card dash-next" aria-labelledby="dash-next-title">
      <div class="card__header"><h2 class="card__title" id="dash-next-title">${icon('arrow-right')}Next class</h2></div>
      <div class="card__body">
        ${current && html`
          <div class="now-class" style="--ev: ${eventColour(current.event)}">
            <span class="now-class__pulse" aria-hidden="true"></span>
            <span><strong>Now:</strong> ${current.event.title}${current.event.location && ` · ${current.event.location}`}</span>
            <span class="now-class__ends">ends ${fmtMinutes(current.endMin)}</span>
          </div>`}
        ${body}
      </div>
    </section>`;
}

function renderToday(todayOccs, at) {
  const minute = nowMinutes(at);
  return html`
    <section class="card dash-today" aria-labelledby="dash-today-title">
      <div class="card__header">
        <h2 class="card__title" id="dash-today-title">${icon('clock')}Today's schedule</h2>
        <a class="link-btn" href="#/timetable">Timetable</a>
      </div>
      <div class="card__body card__body--flush">
        ${todayOccs.length
          ? html`<ol role="list" class="timeline">${todayOccs.map((occ) => {
              const state = occ.endMin <= minute ? 'past' : occ.startMin <= minute ? 'now' : 'future';
              return html`
                <li class="timeline__item timeline__item--${state}">
                  <button type="button" class="timeline__button" data-open-event="${occ.event.id}" data-date="${occ.date}" style="--bar: ${eventColour(occ.event)}">
                    <span class="row__time">${fmtMinutes(occ.startMin)}<small>${fmtMinutes(occ.endMin)}</small></span>
                    <span class="colour-bar"></span>
                    <span class="row__main">
                      <span class="row__title">${occ.event.title}</span>
                      <span class="row__meta">
                        <span>${getEventType(occ.event.typeId).name}</span>
                        ${occ.event.location && html`<span>${icon('map-pin')}${occ.event.location}</span>`}
                      </span>
                    </span>
                    ${state === 'now' && html`<span class="badge badge--success">Now</span>`}
                    ${state === 'past' && html`<span class="badge badge--muted">${icon('check')}Done</span>`}
                  </button>
                </li>`;
            })}</ol>`
          : html`<div class="empty empty--compact"><div class="empty__icon">${icon('sun')}</div>
              <p class="empty__title">No classes today</p><p class="empty__text">A good day to get ahead on coursework.</p></div>`}
      </div>
    </section>`;
}

function renderTodayTasks(today) {
  const tasks = tasksOnActiveBoards().filter((task) => {
    if (isDone(task)) return task.plannedDate === today || task.dueDate === today || task.completedAt?.slice(0, 10) === today;
    return task.dueDate === today || task.plannedDate === today || (task.dueDate && task.dueDate < today);
  });
  tasks.sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || compareByUrgency(a, b));
  const open = tasks.filter((task) => !isDone(task)).length;

  return html`
    <section class="card dash-tasks" aria-labelledby="dash-tasks-title">
      <div class="card__header">
        <h2 class="card__title" id="dash-tasks-title">${icon('check-circle')}Today's tasks</h2>
        <span class="card__subtitle">${open ? `${open} to do` : tasks.length ? 'All done' : ''}</span>
      </div>
      <div class="card__body">
        ${tasks.length
          ? html`<ul role="list" class="task-rows">${tasks.map((task) => renderTaskRow(task))}</ul>`
          : html`<p class="muted-text dash-tasks__empty">Nothing due today. Add something you want to get done:</p>`}
        <form class="inline-add dash-tasks__add" data-today-add>
          ${icon('plus')}
          <label class="sr-only" for="dash-add-task">Add a task for today</label>
          <input class="input input--bare input--sm" id="dash-add-task" name="title" placeholder="Add a task for today…" autocomplete="off">
        </form>
      </div>
    </section>`;
}

function renderProgress(days) {
  const stats = weekTaskStats(days[0], days[6]);
  return html`
    <section class="card dash-progress" aria-labelledby="dash-progress-title">
      <div class="card__header"><h2 class="card__title" id="dash-progress-title">${icon('target')}This week</h2></div>
      <div class="card__body">
        ${stats.total
          ? html`
            <p class="dash-progress__percent"><span class="tabular">${stats.percent}%</span> complete</p>
            <div class="progress progress--lg progress--success" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${stats.percent}" aria-label="Weekly task progress">
              <div class="progress__bar" style="--value: ${stats.percent}"></div>
            </div>
            <dl class="dash-progress__stats">
              <div><dt>Completed</dt><dd class="tabular">${stats.completed}</dd></div>
              <div><dt>Remaining</dt><dd class="tabular">${stats.remaining}</dd></div>
            </dl>`
          : html`<p class="muted-text">No tasks due or planned this week yet.</p>
              <a class="link-btn" href="#/planner">Plan your week →</a>`}
      </div>
    </section>`;
}

function upcomingItems(today) {
  const state = getState();
  const deadlines = tasksOnActiveBoards(state)
    .filter((task) => task.kind === 'assignment' && !isDone(task) && task.dueDate && task.dueDate <= addDays(today, UPCOMING_DEADLINE_DAYS))
    .sort(compareByUrgency);
  const tasks = tasksOnActiveBoards(state)
    .filter((task) => task.kind === 'task' && !isDone(task) && task.dueDate && task.dueDate > today && task.dueDate <= addDays(today, UPCOMING_TASK_DAYS))
    .sort(compareByUrgency);
  const classes = expandOccurrences(state.events, addDays(today, 1), addDays(today, 7)).filter(isUniversity);
  return { deadlines, tasks, classes };
}

function renderUpcoming(today) {
  const items = upcomingItems(today);
  const list = items[upcomingTab];
  let content;
  if (!list.length) {
    const messages = {
      deadlines: 'No assignment deadlines in the next 30 days.',
      classes: 'No classes in the next 7 days.',
      tasks: 'No tasks due in the next two weeks.',
    };
    content = html`<p class="muted-text dash-upcoming__empty">${messages[upcomingTab]}</p>`;
  } else if (upcomingTab === 'classes') {
    const byDate = groupBy(list.slice(0, UPCOMING_LIMIT), (occ) => occ.date);
    content = html`${[...byDate].map(([date, occs]) => html`
      <div class="dash-upcoming__day">
        <h3 class="day-card__label">${relativeDayLabel(date)}</h3>
        <ul role="list" class="day-events">${occs.map((occ) => html`
          <li><button type="button" class="day-event" style="--bar: ${eventColour(occ.event)}" data-open-event="${occ.event.id}" data-date="${occ.date}">
            <span class="colour-bar"></span>
            <span class="day-event__time tabular">${fmtMinutes(occ.startMin)}</span>
            <span class="day-event__title">${occ.event.title}</span>
          </button></li>`)}</ul>
      </div>`)}`;
  } else {
    content = html`<ul role="list" class="task-rows">${list.slice(0, UPCOMING_LIMIT).map((task) => renderTaskRow(task))}</ul>`;
  }

  return html`
    <section class="card dash-upcoming" aria-labelledby="dash-upcoming-title">
      <div class="card__header">
        <h2 class="card__title" id="dash-upcoming-title">${icon('calendar')}Upcoming</h2>
      </div>
      <div class="card__body">
        <div class="segmented segmented--block dash-upcoming__tabs" role="group" aria-label="Upcoming items">
          ${UPCOMING_TABS.map((tab) => html`
            <button type="button" data-upcoming-tab="${tab.id}" aria-pressed="${String(tab.id === upcomingTab)}">
              ${tab.label}${items[tab.id].length > 0 && html`<span class="tab-count">${items[tab.id].length}</span>`}
            </button>`)}
        </div>
        ${content}
      </div>
    </section>`;
}

function miniEvent(occ, place) {
  const { event } = occ;
  const time = fmtTimeRange(event.startTime, event.endTime);
  return html`
    <button type="button" class="mini-week__event ${isClass(event) ? '' : 'mini-week__event--self'}"
      data-open-event="${event.id}" data-date="${occ.date}"
      style="--ev: ${eventColour(event)}; --start-h: ${occ.startH}; --dur-h: ${occ.durH}; --col: ${place.col}; --cols: ${place.cols}"
      aria-label="${event.title}, ${formatDate(occ.date, { weekday: 'long' })} ${time}"
      data-tooltip="${event.title}\n${time}" data-tooltip-mode="truncated" data-tooltip-deep>
      <span class="mini-week__title" data-tooltip-part>${event.title}</span>
      <span class="mini-week__time" data-tooltip-part>${time}</span>
    </button>`;
}

function renderWeekOverview(days) {
  const state = getState();
  const today = todayISO();
  const occurrences = expandOccurrences(state.events, days[0], days[6])
    .map((occ) => ({ ...occ, startH: 0, durH: 0 }));
  const range = visibleRange(occurrences, state.settings);
  const hours = (range.end - range.start) / 60;
  for (const occ of occurrences) {
    occ.startH = (occ.startMin - range.start) / 60;
    occ.durH = (occ.endMin - occ.startMin) / 60;
  }
  const byDate = groupBy(occurrences, (occ) => occ.date);
  const hourMarks = Array.from({ length: hours - 1 }, (_, i) => range.start + (i + 1) * 60);

  return html`
    <section class="card dash-week" aria-labelledby="dash-week-title">
      <div class="card__header">
        <h2 class="card__title" id="dash-week-title">${icon('timetable')}Week overview</h2>
        <a class="link-btn" href="#/timetable">Open timetable →</a>
      </div>
      <div class="card__body">
        <div class="mini-week" style="--hours: ${hours}">
          <div class="mini-week__gutter" aria-hidden="true">
            <div class="mini-week__head"></div>
            <div class="mini-week__scale">
              ${hourMarks.map((minute) => html`<span style="--at: ${(minute - range.start) / 60}">${fmtMinutes(minute)}</span>`)}
            </div>
          </div>
          ${days.map((date) => {
            const occs = byDate.get(date) || [];
            const placement = layoutOverlaps(occs);
            return html`
              <div class="mini-week__day ${date === today ? 'is-today' : ''}">
                <div class="mini-week__head">
                  <span>${formatDate(date, { weekday: 'short' })}</span>
                  <strong>${Number(date.slice(8))}</strong>
                </div>
                <div class="mini-week__track">
                  ${occs.map((occ) => miniEvent(occ, placement.get(occ.key)))}
                </div>
                <span class="mini-week__count">${occs.length ? pluralise(occs.length, 'event') : 'Free'}</span>
              </div>`;
          })}
        </div>
      </div>
    </section>`;
}

function render() {
  if (!el) return;
  const state = getState();
  const at = now();
  const today = todayISO();
  const minute = nowMinutes(at);
  const days = weekDates(today, state.settings.weekStartsOn);
  const todayOccs = expandOccurrences(state.events, today, today);
  const upcoming = upcomingOccurrences(state.events, { days: 7, now: at });
  // Remaining means not started yet; a class in progress shows as "Now" in the cards below.
  const classesLeft = todayOccs.filter((occ) => isUniversity(occ) && occ.startMin > minute);
  const overdue = tasksOnActiveBoards(state).filter((task) => !isDone(task) && task.dueDate && task.dueDate < today).length;
  const isEmpty = !state.events.length && !state.tasks.length && !state.modules.length;

  renderPreservingFocus(el, html`
    <div class="view-sticky">
      <header class="dash-hero">
        <div>
          <p class="dash-hero__date">${formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 class="dash-hero__title" tabindex="-1">${greeting(at)}</h1>
          <p class="dash-hero__summary">${remainingSummary(classesLeft.length, openTasksToday(today).length, overdue)}</p>
          ${nextClassLine(classesLeft[0])}
        </div>
        <div class="dash-clock" aria-label="Current time">
          <span class="dash-clock__time tabular">${fmtMinutes(minute)}</span>
          <span class="dash-clock__day">${formatDate(today, { weekday: 'long' })}</span>
        </div>
      </header>
    </div>

    ${isEmpty && renderWelcome()}

    <div class="dash-grid">
      ${renderNextUp(todayOccs, upcoming, at)}
      ${renderToday(todayOccs, at)}
      ${renderTodayTasks(today)}
      ${renderUpcoming(today)}
      ${renderProgress(days)}
      ${renderWeekOverview(days)}
    </div>
  `.toString());
}

function handleClick(event) {
  const openEvent = event.target.closest('[data-open-event]');
  if (openEvent) {
    openEventDetails(openEvent.dataset.openEvent, { date: openEvent.dataset.date });
    return;
  }
  const tab = event.target.closest('[data-upcoming-tab]');
  if (tab) {
    upcomingTab = tab.dataset.upcomingTab;
    render();
    return;
  }
  const create = event.target.closest('[data-create]');
  if (create) {
    runCreateAction(create.dataset.create);
    return;
  }
  if (event.target.closest('[data-action="sample"]')) {
    loadSampleData();
    toast('Sample data loaded — explore away');
    navigate('dashboard');
  }
}

function handleSubmit(event) {
  if (!event.target.matches('[data-today-add]')) return;
  event.preventDefault();
  const input = event.target.elements.namedItem('title');
  const title = input.value.trim();
  if (!title) return;
  createTask({ title, plannedDate: todayISO() });
  input.value = '';
  toast('Added to today');
}

export default {
  title: 'Dashboard',

  mount(container) {
    el = document.createElement('div');
    el.className = 'view dashboard-view';
    container.append(el);
    el.addEventListener('click', handleClick);
    el.addEventListener('submit', handleSubmit);
    bindTaskActions(el);
    render();
  },

  render,

  unmount() {
    el = null;
  },

  tick() {
    render();
  },
};
