// Modules: overview grid and a per-module page pulling together its classes,
// study progress, assignments, tasks and notes.

import { fmtTimeRange } from '../core/format.js';
import { navigate } from '../core/router.js';
import { getState } from '../core/store.js';
import {
  WEEKDAY_KEYS, formatDate, formatDuration, orderedWeekdays, timeToMinutes, todayISO,
} from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { pluralise } from '../lib/utils.js';
import { openEventDetails } from '../components/event-details.js';
import { openModuleColourMenu } from '../components/module-colour.js';
import { bindProgressActions, renderProgressCard } from '../components/study-progress.js';
import { bindTaskActions } from '../components/task-actions.js';
import { dueBadge, renderTaskRow } from '../components/task-card.js';
import { openEventForm } from '../forms/event-form.js';
import { openModuleForm } from '../forms/module-form.js';
import { openTaskForm } from '../forms/task-form.js';
import { eventsForModule, getEventType, isClass, isRecurring } from '../models/events.js';
import { deleteModule, getModule, getModules } from '../models/modules.js';
import { createNote, noteExcerpt, notesLinkedTo } from '../models/notes.js';
import { compareByUrgency, isDone, tasksForModule } from '../models/tasks.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

let el = null;
let moduleId = null;
let showCompleted = false;

function weeklyMinutes(events) {
  return events
    .filter(isRecurring)
    .reduce((total, event) => total + timeToMinutes(event.endTime) - timeToMinutes(event.startTime), 0);
}

function nextDeadline(tasks) {
  return tasks.filter((task) => !isDone(task) && task.dueDate).sort(compareByUrgency)[0] || null;
}

// Overview ---------------------------------------------------------------------

function renderModuleCard(module) {
  const events = eventsForModule(module.id);
  const tasks = tasksForModule(module.id);
  const open = tasks.filter((task) => !isDone(task));
  const notes = notesLinkedTo({ moduleId: module.id });
  const deadline = nextDeadline(tasks);
  return html`
    <a class="module-card" href="#/modules/${module.id}" style="--mod: ${module.colour}">
      <span class="module-card__head">
        <span class="module-card__icon" aria-hidden="true">${icon('modules')}</span>
        ${module.code && html`<span class="module-card__code">${module.code}</span>`}
      </span>
      <span class="module-card__name">${module.name}</span>
      <span class="module-card__lecturer">${module.lecturer || 'No lecturer set'}</span>
      <span class="module-card__stats">
        <span><strong>${events.filter((event) => isRecurring(event) && isClass(event)).length}</strong> classes/wk</span>
        <span><strong>${open.length}</strong> open tasks</span>
        <span><strong>${notes.length}</strong> notes</span>
      </span>
      <span class="module-card__next">
        ${deadline ? html`${icon('flag')}<span class="module-card__deadline">${deadline.title}</span>${dueBadge(deadline)}` : html`<span class="muted-text">No upcoming deadlines</span>`}
      </span>
    </a>`;
}

function renderOverview() {
  const modules = getModules();
  return html`
    <div class="view-sticky">
      <header class="view-header">
        <div>
          <h1 class="view-header__title" tabindex="-1">Modules</h1>
          <p class="view-header__subtitle">Each module gathers its classes, deadlines, tasks and notes.</p>
        </div>
        <div class="view-header__actions">
          <button type="button" class="btn btn--primary" data-action="new-module">${icon('plus')}New module</button>
        </div>
      </header>
    </div>
    ${modules.length
      ? html`<div class="module-grid">${modules.map(renderModuleCard)}</div>`
      : html`<div class="card"><div class="empty">
          <div class="empty__icon">${icon('modules')}</div>
          <p class="empty__title">No modules yet</p>
          <p class="empty__text">Add the modules you're taking this term. Classes, tasks and notes can then be linked to them.</p>
          <div class="empty__actions"><button type="button" class="btn btn--primary" data-action="new-module">${icon('plus')}Add your first module</button></div>
        </div></div>`}`;
}

// Detail -----------------------------------------------------------------------

function sectionHeader(title, iconName, action, actionLabel) {
  return html`
    <div class="card__header">
      <h2 class="card__title">${icon(iconName)}${title}</h2>
      <button type="button" class="btn btn--sm btn--ghost" data-action="${action}">${icon('plus')}${actionLabel}</button>
    </div>`;
}

/**
 * Weekly schedule for a module: its classes, and separately the study
 * sessions planned for it (reading, prep, coursework…).
 */
function renderClasses(allEvents) {
  const events = allEvents.filter((event) => isClass(event));
  const studyBlocks = allEvents.filter((event) => !isClass(event) && isRecurring(event));
  const order = orderedWeekdays(getState().settings.weekStartsOn);
  const byWeekday = (a, b) => order.indexOf(WEEKDAY_KEYS.indexOf(a.day)) - order.indexOf(WEEKDAY_KEYS.indexOf(b.day))
    || a.startTime.localeCompare(b.startTime);
  const weekly = events.filter(isRecurring).sort(byWeekday);
  const dayName = (event) => event.day.charAt(0).toUpperCase() + event.day.slice(1);
  const today = todayISO();
  const oneOff = events.filter((event) => !isRecurring(event) && event.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const row = (event, when) => html`
    <li>
      <button type="button" class="module-class" data-open-event="${event.id}">
        <span class="module-class__when">${when}</span>
        <span class="module-class__time tabular">${fmtTimeRange(event.startTime, event.endTime)}</span>
        <span class="module-class__title">${event.title}<small>${getEventType(event.typeId).name}</small></span>
        <span class="module-class__place">${event.location && html`${icon('map-pin')}${event.location}`}</span>
      </button>
    </li>`;

  return html`
    <section class="card module-section">
      ${sectionHeader('Classes', 'timetable', 'add-class', 'Add class')}
      <div class="card__body">
        ${weekly.length || oneOff.length
          ? html`
            ${weekly.length > 0 && html`<ul role="list" class="module-classes">${weekly.map((event) => row(event, dayName(event)))}</ul>`}
            ${oneOff.length > 0 && html`
              <h3 class="day-card__label module-section__sub">Upcoming one-off events</h3>
              <ul role="list" class="module-classes">${oneOff.map((event) => row(event, formatDate(event.date, { weekday: 'short', day: 'numeric', month: 'short' })))}</ul>`}`
          : html`<p class="muted-text">No classes linked to this module yet.</p>`}
        ${studyBlocks.length > 0 && html`
          <h3 class="day-card__label module-section__sub">Planned study each week · ${formatDuration(weeklyMinutes(studyBlocks))}</h3>
          <ul role="list" class="module-classes">${studyBlocks.sort(byWeekday).map((event) => row(event, dayName(event)))}</ul>`}
      </div>
    </section>`;
}

function renderTaskSection({ title, iconName, action, actionLabel, tasks, emptyText, collapsible = false }) {
  const open = tasks.filter((task) => !isDone(task)).sort(compareByUrgency);
  const done = tasks.filter(isDone).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  return html`
    <section class="card module-section">
      ${sectionHeader(title, iconName, action, actionLabel)}
      <div class="card__body">
        ${open.length
          ? html`<ul role="list" class="task-rows">${open.map((task) => renderTaskRow(task, { showModule: false }))}</ul>`
          : html`<p class="muted-text">${emptyText}</p>`}
        ${done.length > 0 && (collapsible
          ? html`
            <button type="button" class="link-btn module-section__toggle" data-action="toggle-completed" aria-expanded="${String(showCompleted)}">
              ${showCompleted ? 'Hide' : 'Show'} ${pluralise(done.length, 'completed task')}
            </button>
            ${showCompleted && html`<ul role="list" class="task-rows">${done.map((task) => renderTaskRow(task, { showModule: false }))}</ul>`}`
          : html`<ul role="list" class="task-rows module-section__done">${done.map((task) => renderTaskRow(task, { showModule: false }))}</ul>`)}
      </div>
    </section>`;
}

function renderNotes(notes) {
  return html`
    <section class="card module-section">
      ${sectionHeader('Notes', 'notes', 'add-note', 'New note')}
      <div class="card__body">
        ${notes.length
          ? html`<ul role="list" class="linked-notes">${notes.map((note) => html`
              <li><a class="linked-note" href="#/notes/${note.id}">
                ${icon('notes')}<span><strong>${note.title}</strong><small>${noteExcerpt(note, 90) || 'Empty note'}</small></span>
              </a></li>`)}</ul>`
          : html`<p class="muted-text">No notes for this module yet.</p>`}
      </div>
    </section>`;
}

function renderDetail(module) {
  const events = eventsForModule(module.id);
  const tasks = tasksForModule(module.id);
  const assignments = tasks.filter((task) => task.kind === 'assignment');
  const otherTasks = tasks.filter((task) => task.kind !== 'assignment');
  const notes = notesLinkedTo({ moduleId: module.id });
  const minutes = weeklyMinutes(events.filter((event) => isClass(event)));
  const studyMinutes = weeklyMinutes(events.filter((event) => !isClass(event)));
  const deadline = nextDeadline(assignments.length ? assignments : tasks);

  return html`
    <div class="view-sticky">
      <a class="back-link" href="#/modules">${icon('arrow-left')}All modules</a>
      <header class="view-header module-header" style="--mod: ${module.colour}">
        <div class="module-header__main">
          <button type="button" class="module-header__icon" data-action="colour" aria-label="Change ${module.name} colour" title="Change colour">
            ${icon('modules')}<span class="module-header__swatch" aria-hidden="true">${icon('palette')}</span>
          </button>
          <div>
            <p class="view-header__eyebrow">${module.code && html`<span class="badge badge--tinted" style="--tint: ${module.colour}">${module.code}</span>`}${module.lecturer && html`<span>${icon('user')}${module.lecturer}</span>`}</p>
            <h1 class="view-header__title" tabindex="-1">${module.name}</h1>
          </div>
        </div>
        <div class="view-header__actions">
          <button type="button" class="btn btn--secondary" data-action="edit">${icon('edit')}Edit</button>
          <button type="button" class="btn btn--danger-ghost" data-action="delete">${icon('trash')}Delete</button>
        </div>
      </header>
    </div>

    ${module.description && html`<p class="module-description">${module.description}</p>`}

    <dl class="module-stats">
      <div class="module-stat"><dt>Classes per week</dt><dd>${events.filter((event) => isRecurring(event) && isClass(event)).length}</dd></div>
      <div class="module-stat"><dt>Contact hours / week</dt><dd>${minutes ? formatDuration(minutes) : '—'}</dd></div>
      <div class="module-stat"><dt>Planned study / week</dt><dd>${studyMinutes ? formatDuration(studyMinutes) : '—'}</dd></div>
      <div class="module-stat"><dt>Open tasks</dt><dd>${tasks.filter((task) => !isDone(task)).length}</dd></div>
      <div class="module-stat"><dt>Next deadline</dt><dd class="module-stat__deadline">${deadline ? html`<span>${deadline.title}</span>${dueBadge(deadline)}` : '—'}</dd></div>
    </dl>

    <div class="module-layout">
      ${renderClasses(events)}
      ${renderProgressCard(module, { variant: 'module' })}
      ${renderTaskSection({ title: 'Assignments & deadlines', iconName: 'flag', action: 'add-assignment', actionLabel: 'Add', tasks: assignments, emptyText: 'No assignments yet.' })}
      ${renderTaskSection({ title: 'Tasks', iconName: 'check-circle', action: 'add-task', actionLabel: 'Add task', tasks: otherTasks, emptyText: 'No open tasks.', collapsible: true })}
      ${renderNotes(notes)}
    </div>`;
}

function render() {
  if (!el) return;
  if (moduleId) {
    const module = getModule(moduleId);
    if (!module) {
      moduleId = null;
      navigate('modules');
      return;
    }
    renderPreservingFocus(el, renderDetail(module).toString());
  } else {
    renderPreservingFocus(el, renderOverview().toString());
  }
}

async function removeModule() {
  const module = getModule(moduleId);
  if (!module) return;
  const eventCount = eventsForModule(module.id).length;
  const result = await confirmDialog({
    title: `Delete ${module.name}?`,
    message: 'Linked tasks and notes will be kept but no longer belong to a module.',
    confirmLabel: 'Delete module',
    checkbox: eventCount ? { label: `Also delete its ${pluralise(eventCount, 'class', 'classes')} from the timetable`, checked: true } : null,
  });
  if (!result) return;
  deleteModule(module.id, { deleteEvents: Boolean(result.checked) });
  navigate('modules');
  toast(`Module “${module.name}” deleted`);
}

function handleClick(event) {
  const openEvent = event.target.closest('[data-open-event]');
  if (openEvent) {
    openEventDetails(openEvent.dataset.openEvent);
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  const module = getModule(moduleId);
  switch (action) {
    case 'new-module':
      openModuleForm({ onSaved: (created) => navigate(`modules/${created.id}`) });
      break;
    case 'edit':
      openModuleForm({ module });
      break;
    case 'colour':
      openModuleColourMenu(event.target.closest('[data-action]'), moduleId);
      break;
    case 'delete':
      removeModule();
      break;
    case 'add-class':
      openEventForm({ defaults: { category: 'university', repeat: 'weekly', moduleId } });
      break;
    case 'add-assignment':
      openTaskForm({ defaults: { kind: 'assignment', priority: 'high', moduleId } });
      break;
    case 'add-task':
      openTaskForm({ defaults: { moduleId } });
      break;
    case 'add-note': {
      const note = createNote({ title: `${module.name} notes`, moduleId });
      navigate(`notes/${note.id}`);
      break;
    }
    case 'toggle-completed':
      showCompleted = !showCompleted;
      render();
      break;
    default:
  }
}

export default {
  title: () => (moduleId && getModule(moduleId) ? getModule(moduleId).name : 'Modules'),

  mount(container, params) {
    el = document.createElement('div');
    el.className = 'view modules-view';
    container.append(el);
    el.addEventListener('click', handleClick);
    bindTaskActions(el);
    bindProgressActions(el);
    moduleId = params[0] || null;
    render();
  },

  update(params) {
    const next = params[0] || null;
    if (next !== moduleId) {
      showCompleted = false;
      el.closest('.main').scrollTop = 0;
    }
    moduleId = next;
    render();
  },

  render,

  unmount() {
    el = null;
  },
};
