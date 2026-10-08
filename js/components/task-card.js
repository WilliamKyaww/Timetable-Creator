// Task presentation shared by the board, lists, dashboard, planner and modules.

import { fmtTime } from '../core/format.js';
import { describeDueDate } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { getModule } from '../models/modules.js';
import { isDone, isOverdue, priorityLabel, subtaskProgress } from '../models/tasks.js';
import { icon, priorityIcon } from '../ui/icons.js';

export function moduleBadge(moduleId, { short = false } = {}) {
  const module = getModule(moduleId);
  if (!module) return '';
  return html`<span class="badge badge--tinted" style="--tint: ${module.colour}" title="${module.name}">${short && module.code ? module.code : module.name}</span>`;
}

export function priorityBadge(priority) {
  return html`<span class="priority priority--${priority}">${priorityIcon(priority)}<span>${priorityLabel(priority)}</span></span>`;
}

export function dueBadge(task) {
  if (!task.dueDate) return '';
  if (isDone(task)) {
    return html`<span class="due due--muted">${icon('calendar')}${describeDueDate(task.dueDate).text.replace(/^Overdue by .*/, 'Was due')}</span>`;
  }
  const due = describeDueDate(task.dueDate);
  const time = task.dueTime ? ` · ${fmtTime(task.dueTime)}` : '';
  return html`<span class="due due--${due.tone}">${icon(due.tone === 'danger' ? 'alert' : 'calendar')}${due.text}${time}</span>`;
}

export function kindBadge(task) {
  return task.kind === 'assignment' ? html`<span class="badge badge--accent">${icon('flag')}Assignment</span>` : '';
}

export function progressBar(task) {
  const { done, total, percent } = subtaskProgress(task);
  if (!total) return '';
  return html`
    <div class="task-progress" title="${done} of ${total} subtasks completed">
      <div class="progress progress--success" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="Subtasks completed">
        <div class="progress__bar" style="--value: ${percent}"></div>
      </div>
      <span class="tabular">${done}/${total}</span>
    </div>`;
}

/**
 * Kanban card. Wrap in a list with data-drop-zone to make it draggable.
 * A read-only card (on an archived board) can be opened but not changed or dragged.
 */
export function renderTaskCard(task, { readOnly = false } = {}) {
  const done = isDone(task);
  return html`
    <article class="task-card ${done ? 'is-done' : ''} ${isOverdue(task) ? 'is-overdue' : ''} ${readOnly ? 'is-read-only' : ''} priority-edge--${task.priority}"
      ${readOnly ? '' : html`data-drag-id="${task.id}"`} data-task-id="${task.id}">
      <div class="task-card__top">
        <input type="checkbox" class="checkbox checkbox--round checkbox--success" data-toggle-task="${task.id}"
          ${done ? 'checked' : ''} ${readOnly ? 'disabled' : ''} aria-label="Mark “${task.title}” as ${done ? 'not done' : 'done'}">
        <button type="button" class="task-card__title" data-open-task="${task.id}">${task.title}</button>
        ${!readOnly && html`<button type="button" class="icon-btn icon-btn--xs task-card__menu" data-task-menu="${task.id}" aria-label="Options for “${task.title}”">${icon('more')}</button>`}
      </div>
      ${task.moduleId && html`<div class="task-card__module">${moduleBadge(task.moduleId)}</div>`}
      <div class="task-card__meta">
        ${kindBadge(task)}
        ${dueBadge(task)}
        ${priorityBadge(task.priority)}
      </div>
      ${progressBar(task)}
      ${(task.tags.length > 0 || !readOnly) && html`
        <div class="task-card__footer">
          ${task.tags.length > 0 && html`<div class="task-card__tags">${task.tags.map((tag) => html`<span class="tag">#${tag}</span>`)}</div>`}
          ${!readOnly && html`
            <div class="task-card__actions">
              <button type="button" class="task-card__action task-card__action--edit" data-open-task="${task.id}" data-no-drag
                aria-label="Edit “${task.title}”" title="Edit">${icon('edit')}</button>
              <button type="button" class="task-card__action task-card__action--delete" data-delete-task="${task.id}" data-no-drag
                aria-label="Delete “${task.title}”" title="Delete">${icon('trash')}</button>
            </div>`}
        </div>`}
    </article>`;
}

/** Compact row with a completion checkbox, used in lists outside the board. */
export function renderTaskRow(task, { showModule = true, showDue = true, draggable = false } = {}) {
  const done = isDone(task);
  const { done: subDone, total } = subtaskProgress(task);
  return html`
    <li class="task-row ${done ? 'is-done' : ''} ${isOverdue(task) ? 'is-overdue' : ''}" ${draggable ? html`data-drag-id="${task.id}"` : ''}>
      <input type="checkbox" class="checkbox checkbox--round checkbox--success" data-toggle-task="${task.id}"
        ${done ? 'checked' : ''} aria-label="Mark “${task.title}” as ${done ? 'not done' : 'done'}">
      <div class="task-row__main">
        <button type="button" class="task-row__title" data-open-task="${task.id}">${task.kind === 'assignment' ? icon('flag', { className: 'task-row__flag' }) : ''}${task.title}</button>
        <span class="task-row__meta">
          ${showModule && moduleBadge(task.moduleId, { short: true })}
          ${showDue && dueBadge(task)}
          ${task.priority === 'high' || task.priority === 'urgent' ? priorityBadge(task.priority) : ''}
          ${total > 0 && html`<span class="due">${icon('check')}${subDone}/${total}</span>`}
        </span>
      </div>
    </li>`;
}
