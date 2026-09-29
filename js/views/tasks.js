// Task management: Kanban board and sortable list view with filtering.

import { TASK_KINDS, TASK_PRIORITIES, TASK_STATUSES } from '../core/schema.js';
import { getState } from '../core/store.js';
import { getPref, setPref } from '../core/ui-prefs.js';
import { addDays, startOfWeek, todayISO } from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { createSortable } from '../lib/sortable.js';
import { compareValues, normaliseSearchText, orderBetween, pluralise } from '../lib/utils.js';
import { bindTaskActions } from '../components/task-actions.js';
import {
  dueBadge, kindBadge, moduleBadge, priorityBadge, progressBar, renderTaskCard,
} from '../components/task-card.js';
import { openTaskForm } from '../forms/task-form.js';
import { getModules, moduleLabel } from '../models/modules.js';
import {
  compareByOrder, compareByUrgency, createTask, getTask, isDone, isOverdue, setTaskStatus, statusLabel,
} from '../models/tasks.js';
import { options } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';

const DONE_COLUMN_LIMIT = 15;
const DUE_FILTERS = [
  { id: '', label: 'Any due date' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'today', label: 'Due today' },
  { id: 'week', label: 'Due this week' },
  { id: 'next7', label: 'Due in next 7 days' },
  { id: 'none', label: 'No due date' },
];
const SORTS = [
  { id: 'due', label: 'Sort: Due date' },
  { id: 'priority', label: 'Sort: Priority' },
  { id: 'created', label: 'Sort: Newest' },
  { id: 'title', label: 'Sort: Title' },
];
const PRIORITY_RANK = Object.fromEntries(TASK_PRIORITIES.map((p) => [p.id, p.rank]));
const EMPTY_FILTERS = { text: '', status: '', moduleId: '', priority: '', due: '', kind: '' };

let el = null;
let sortable = null;
let view = null;
let quickAddStatus = null;
let showAllDone = false;
let filtersOpen = false; // only matters on small screens, where filters collapse
let sortBy = getPref('tasks.sort', 'due');
const filters = { ...EMPTY_FILTERS, ...getPref('tasks.filters', {}), text: '' };

function persistFilters() {
  const { text, ...rest } = filters;
  setPref('tasks.filters', rest);
}

function hasFilters() {
  return Object.entries(filters).some(([, value]) => value);
}

function matchesDue(task) {
  const today = todayISO();
  switch (filters.due) {
    case 'overdue': return isOverdue(task, today);
    case 'today': return task.dueDate === today;
    case 'week': {
      const start = startOfWeek(today, getState().settings.weekStartsOn);
      return Boolean(task.dueDate) && task.dueDate >= start && task.dueDate <= addDays(start, 6);
    }
    case 'next7': return Boolean(task.dueDate) && task.dueDate >= today && task.dueDate <= addDays(today, 7);
    case 'none': return !task.dueDate;
    default: return true;
  }
}

function filteredTasks() {
  const terms = normaliseSearchText(filters.text).split(/\s+/).filter(Boolean);
  return getState().tasks.filter((task) => {
    if (filters.status && task.status !== filters.status) return false;
    if (filters.moduleId && task.moduleId !== filters.moduleId) return false;
    if (filters.priority && task.priority !== filters.priority) return false;
    if (filters.kind && task.kind !== filters.kind) return false;
    if (!matchesDue(task)) return false;
    if (terms.length) {
      const text = normaliseSearchText([task.title, task.description, task.project, task.tags.join(' ')].join(' '));
      if (!terms.every((term) => text.includes(term))) return false;
    }
    return true;
  });
}

function renderFilters() {
  const activeCount = Object.entries(filters).filter(([key, value]) => key !== 'text' && value).length;
  return html`
    <div class="toolbar task-filters ${filtersOpen ? 'is-open' : ''}">
      <label class="task-filters__search">
        ${icon('search')}
        <span class="sr-only">Filter tasks</span>
        <input class="input input--sm" type="search" id="task-filter-text" data-filter="text" value="${filters.text}" placeholder="Filter tasks…" autocomplete="off">
      </label>
      <button type="button" class="btn btn--sm btn--secondary task-filters__toggle" data-action="toggle-filters" aria-expanded="${String(filtersOpen)}">
        ${icon('filter')}Filters${activeCount > 0 && html` <span class="tab-count">${activeCount}</span>`}
      </button>
      <label class="sr-only" for="task-filter-status">Status</label>
      <select class="select select--sm select--inline" id="task-filter-status" data-filter="status">
        <option value="">All statuses</option>${options(TASK_STATUSES, filters.status)}
      </select>
      <label class="sr-only" for="task-filter-module">Module</label>
      <select class="select select--sm select--inline" id="task-filter-module" data-filter="moduleId">
        <option value="">All modules</option>
        ${options(getModules().map((module) => ({ id: module.id, label: moduleLabel(module) })), filters.moduleId)}
      </select>
      <label class="sr-only" for="task-filter-priority">Priority</label>
      <select class="select select--sm select--inline" id="task-filter-priority" data-filter="priority">
        <option value="">Any priority</option>${options(TASK_PRIORITIES, filters.priority)}
      </select>
      <label class="sr-only" for="task-filter-due">Due date</label>
      <select class="select select--sm select--inline" id="task-filter-due" data-filter="due">${options(DUE_FILTERS, filters.due)}</select>
      <label class="sr-only" for="task-filter-kind">Type</label>
      <select class="select select--sm select--inline" id="task-filter-kind" data-filter="kind">
        <option value="">Tasks & assignments</option>${options(TASK_KINDS.map((kind) => ({ ...kind, label: `${kind.label}s only` })), filters.kind)}
      </select>
      ${hasFilters() && html`<button type="button" class="btn btn--sm btn--ghost" data-action="clear-filters">${icon('x')}Clear</button>`}
    </div>`;
}

function renderColumn(status, tasks, totalTasks) {
  const sorted = [...tasks].sort(compareByOrder);
  const limit = status.id === 'done' && !showAllDone ? DONE_COLUMN_LIMIT : Infinity;
  const visible = sorted.slice(0, limit);
  const adding = quickAddStatus === status.id;
  return html`
    <section class="board-col board-col--${status.id}" aria-labelledby="col-${status.id}">
      <header class="board-col__header">
        <span class="status-dot status-dot--${status.id}" aria-hidden="true"></span>
        <h2 class="board-col__title" id="col-${status.id}">${status.label}</h2>
        <span class="board-col__count" aria-label="${pluralise(tasks.length, 'task')}">${tasks.length}</span>
        <button type="button" class="icon-btn icon-btn--sm board-col__add" data-quick-add="${status.id}" aria-label="Add task to ${status.label}" title="Add task">${icon('plus')}</button>
      </header>
      ${adding && html`
        <form class="quick-add" data-quick-add-form="${status.id}">
          <label class="sr-only" for="quick-add-${status.id}">New task title</label>
          <input class="input input--sm" id="quick-add-${status.id}" name="title" placeholder="Task title, then Enter" autocomplete="off">
          <div class="quick-add__actions">
            <button type="submit" class="btn btn--sm btn--primary">Add</button>
            <button type="button" class="btn btn--sm btn--ghost" data-action="cancel-quick-add">Cancel</button>
          </div>
        </form>`}
      <div class="board-col__list" data-drop-zone data-status="${status.id}">
        ${visible.map(renderTaskCard)}
        ${!tasks.length && html`
          <div class="board-col__empty">
            ${totalTasks === 0 && status.id === 'todo'
              ? html`<strong>Nothing here yet.</strong><span>Add your first task.</span>`
              : html`<span>${hasFilters() ? 'No matching tasks' : 'Drop tasks here'}</span>`}
          </div>`}
      </div>
      ${sorted.length > visible.length && html`
        <button type="button" class="board-col__more" data-action="show-all-done">Show ${sorted.length - visible.length} more</button>`}
    </section>`;
}

function renderBoard(tasks, totalTasks) {
  const statuses = filters.status ? TASK_STATUSES.filter((s) => s.id === filters.status) : TASK_STATUSES;
  return html`
    <div class="board" data-scroll-key="board">
      ${statuses.map((status) => renderColumn(status, tasks.filter((task) => task.status === status.id), totalTasks))}
    </div>`;
}

function sortForList(tasks) {
  const list = [...tasks];
  if (sortBy === 'priority') return list.sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || compareByUrgency(a, b));
  if (sortBy === 'created') return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (sortBy === 'title') return list.sort((a, b) => a.title.localeCompare(b.title));
  return list.sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || compareValues(a.dueDate, b.dueDate) || compareByUrgency(a, b));
}

function renderList(tasks) {
  if (!tasks.length) {
    return html`
      <div class="card"><div class="empty">
        <div class="empty__icon">${icon('check-circle')}</div>
        <p class="empty__title">${hasFilters() ? 'No tasks match your filters' : 'Nothing here yet. Add your first task.'}</p>
        <div class="empty__actions">
          ${hasFilters()
            ? html`<button type="button" class="btn btn--secondary" data-action="clear-filters">Clear filters</button>`
            : html`<button type="button" class="btn btn--primary" data-action="new-task">${icon('plus')}New task</button>`}
        </div>
      </div></div>`;
  }
  return html`
    <div class="card task-table-wrap" data-scroll-key="task-list">
      <table class="task-table">
        <thead>
          <tr>
            <th scope="col" class="task-table__check"><span class="sr-only">Done</span></th>
            <th scope="col">Task</th>
            <th scope="col">Module</th>
            <th scope="col">Due</th>
            <th scope="col">Priority</th>
            <th scope="col">Status</th>
            <th scope="col"><span class="sr-only">Options</span></th>
          </tr>
        </thead>
        <tbody>
          ${sortForList(tasks).map((task) => html`
            <tr class="${isDone(task) ? 'is-done' : ''}">
              <td class="task-table__check">
                <input type="checkbox" class="checkbox checkbox--round checkbox--success" data-toggle-task="${task.id}" ${isDone(task) ? 'checked' : ''} aria-label="Mark “${task.title}” as ${isDone(task) ? 'not done' : 'done'}">
              </td>
              <td class="task-table__title">
                <button type="button" class="task-row__title" data-open-task="${task.id}">${task.title}</button>
                <span class="task-table__sub">
                  ${kindBadge(task)}
                  ${progressBar(task)}
                  ${task.tags.map((tag) => html`<span class="tag">#${tag}</span>`)}
                </span>
              </td>
              <td>${moduleBadge(task.moduleId, { short: true }) || html`<span class="muted-text">—</span>`}</td>
              <td>${dueBadge(task) || html`<span class="muted-text">—</span>`}</td>
              <td>${priorityBadge(task.priority)}</td>
              <td>
                <label class="sr-only" for="status-${task.id}">Status of ${task.title}</label>
                <select class="select select--sm status-select status-select--${task.status}" id="status-${task.id}" data-status-select="${task.id}">${options(TASK_STATUSES, task.status)}</select>
              </td>
              <td><button type="button" class="icon-btn icon-btn--sm" data-task-menu="${task.id}" aria-label="Options for “${task.title}”">${icon('more')}</button></td>
            </tr>`)}
        </tbody>
      </table>
    </div>`;
}

function render() {
  if (!el) return;
  if (filters.moduleId && !getState().modules.some((module) => module.id === filters.moduleId)) filters.moduleId = '';
  const all = getState().tasks;
  const tasks = filteredTasks();
  const open = all.filter((task) => !isDone(task));
  const overdue = open.filter((task) => isOverdue(task)).length;

  renderPreservingFocus(el, html`
    <header class="view-header">
      <div>
        <h1 class="view-header__title" tabindex="-1">Tasks</h1>
        <p class="view-header__subtitle">
          ${pluralise(open.length, 'open task')}${overdue > 0 && html` · <span class="text-danger">${overdue} overdue</span>`}
        </p>
      </div>
      <div class="view-header__actions">
        ${view === 'list' && html`
          <label class="sr-only" for="task-sort">Sort tasks</label>
          <select class="select select--sm select--inline" id="task-sort" data-sort>${options(SORTS, sortBy)}</select>`}
        <div class="segmented" role="group" aria-label="Task view">
          <button type="button" data-view="board" aria-pressed="${String(view === 'board')}">${icon('board')}Board</button>
          <button type="button" data-view="list" aria-pressed="${String(view === 'list')}">${icon('list')}List</button>
        </div>
        <button type="button" class="btn btn--primary" data-action="new-task">${icon('plus')}New task</button>
      </div>
    </header>
    ${renderFilters()}
    ${view === 'board' ? renderBoard(tasks, all.length) : renderList(tasks)}
  `.toString());

  if (quickAddStatus) {
    const input = el.querySelector(`[data-quick-add-form="${quickAddStatus}"] input`);
    if (input && document.activeElement !== input && !document.querySelector('dialog[open]:not(.is-closing)')) input.focus();
  }
}

function handleClick(event) {
  const viewButton = event.target.closest('[data-view]');
  if (viewButton) {
    view = viewButton.dataset.view;
    setPref('tasks.view', view);
    render();
    return;
  }
  const quickAdd = event.target.closest('[data-quick-add]');
  if (quickAdd) {
    quickAddStatus = quickAddStatus === quickAdd.dataset.quickAdd ? null : quickAdd.dataset.quickAdd;
    render();
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'new-task') {
    openTaskForm({ defaults: { status: filters.status || 'todo', moduleId: filters.moduleId, priority: filters.priority || undefined } });
  } else if (action === 'clear-filters') {
    Object.assign(filters, EMPTY_FILTERS);
    persistFilters();
    render();
  } else if (action === 'cancel-quick-add') {
    quickAddStatus = null;
    render();
  } else if (action === 'toggle-filters') {
    filtersOpen = !filtersOpen;
    render();
  } else if (action === 'show-all-done') {
    showAllDone = true;
    render();
  }
}

function handleInput(event) {
  if (event.target.dataset.filter === 'text') {
    filters.text = event.target.value;
    render();
  }
}

function handleChange(event) {
  const { filter, statusSelect } = event.target.dataset;
  if (filter && filter !== 'text') {
    filters[filter] = event.target.value;
    persistFilters();
    render();
  } else if (statusSelect) {
    setTaskStatus(statusSelect, event.target.value);
    toast(`Moved to ${statusLabel(event.target.value)}`);
  } else if (event.target.matches('[data-sort]')) {
    sortBy = event.target.value;
    setPref('tasks.sort', sortBy);
    render();
  }
}

function handleSubmit(event) {
  const form = event.target.closest('[data-quick-add-form]');
  if (!form) return;
  event.preventDefault();
  const input = form.elements.namedItem('title');
  const title = input.value.trim();
  if (!title) return;
  createTask({ title, status: form.dataset.quickAddForm, moduleId: filters.moduleId || null, priority: filters.priority || undefined });
  input.value = '';
  toast('Task added');
}

function handleKeydown(event) {
  if (event.key === 'Escape' && event.target.closest('[data-quick-add-form]')) {
    event.preventDefault();
    const status = quickAddStatus;
    quickAddStatus = null;
    render();
    el.querySelector(`[data-quick-add="${status}"]`)?.focus();
  }
}

function handleDrop({ id, zone, beforeId, afterId }) {
  const task = getTask(id);
  if (!task) return;
  const status = zone.dataset.status;
  const order = orderBetween(getTask(beforeId)?.order ?? null, getTask(afterId)?.order ?? null);
  setTaskStatus(id, status, order);
  if (status !== task.status) toast(status === 'done' ? `Completed “${task.title}”` : `Moved to ${statusLabel(status)}`);
}

export default {
  title: 'Tasks',

  mount(container) {
    el = document.createElement('div');
    el.className = 'view view--fill tasks-view';
    container.append(el);
    view = getPref('tasks.view', getState().settings.defaultTaskView);
    el.addEventListener('click', handleClick);
    el.addEventListener('input', handleInput);
    el.addEventListener('change', handleChange);
    el.addEventListener('submit', handleSubmit);
    el.addEventListener('keydown', handleKeydown);
    bindTaskActions(el);
    sortable = createSortable(el, { item: '.task-card', zone: '[data-drop-zone]', onDrop: handleDrop });
    render();
  },

  render,

  unmount() {
    sortable?.destroy();
    sortable = null;
    el = null;
    quickAddStatus = null;
  },
};
