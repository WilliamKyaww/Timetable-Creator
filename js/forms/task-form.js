// Detailed task view: create or edit every property of a task, including
// subtasks, tags and linked notes. Tasks on an archived board open read-only.

import { navigate } from '../core/router.js';
import { TASK_KINDS, TASK_PRIORITIES } from '../core/schema.js';
import { getState } from '../core/store.js';
import { formatDateTimeStamp, isValidISODate, isValidTime } from '../lib/dates.js';
import { html } from '../lib/html.js';
import {
  activeBoards, boardColumns, defaultBoardId, getBoard, isBoardArchived,
} from '../models/boards.js';
import { getModules, moduleLabel } from '../models/modules.js';
import { createNote, noteExcerpt, notesLinkedTo } from '../models/notes.js';
import {
  allProjects, allTags, createTask, deleteTask, newSubtask, subtaskProgress, taskIncludedInCalendar, updateTask,
} from '../models/tasks.js';
import {
  applyErrors, mountTagInput, options, readRadio, submitOnModEnter, trackDirty,
} from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { toast, undoToast } from '../ui/toast.js';
import { uid } from '../lib/utils.js';

function subtasksMarkup(subtasks) {
  if (!subtasks.length) return '';
  return html`${subtasks.map((sub) => html`
    <li class="subtask ${sub.done ? 'is-done' : ''}">
      <input type="checkbox" class="checkbox checkbox--success" data-subtask-toggle="${sub.id}" ${sub.done ? 'checked' : ''} aria-label="Completed: ${sub.title}">
      <input class="input input--bare input--sm subtask__title" value="${sub.title}" data-subtask-title="${sub.id}" aria-label="Subtask title">
      <button type="button" class="icon-btn icon-btn--xs subtask__remove" data-subtask-remove="${sub.id}" aria-label="Remove subtask ${sub.title}">${icon('x')}</button>
    </li>`)}`;
}

function linkedNotesMarkup(task) {
  const notes = notesLinkedTo({ taskId: task.id });
  return html`
    <section class="task-form__section">
      <div class="task-form__section-header">
        <h3 class="field__label">Linked notes</h3>
        <button type="button" class="btn btn--sm btn--ghost" data-action="new-note">${icon('plus')}New note</button>
      </div>
      ${notes.length
        ? html`<ul role="list" class="linked-notes">${notes.map((note) => html`
            <li><button type="button" class="linked-note" data-open-note="${note.id}">
              ${icon('notes')}<span><strong>${note.title}</strong><small>${noteExcerpt(note, 80) || 'Empty note'}</small></span>
            </button></li>`)}</ul>`
        : html`<p class="muted-text">No notes linked to this task yet.</p>`}
    </section>`;
}

function statusOptions(boardId, status) {
  return options(boardColumns(boardId), status, { labelKey: 'name' });
}

function renderBody(task, { isEdit, readOnly }) {
  const modules = getModules();
  const boards = activeBoards();
  const projectListId = uid('projects');
  const form = html`
    <div class="task-form">
      <div class="task-form__main">
        <div class="field">
          <label class="sr-only" for="tf-title">Task title</label>
          <input class="input input--lg input--bare task-form__title" id="tf-title" name="title" value="${task.title}" placeholder="What needs doing?" autocomplete="off" autofocus>
          <p class="field__error" data-error-for="title"></p>
        </div>
        <div class="field">
          <label class="field__label" for="tf-description">Description</label>
          <textarea class="textarea" id="tf-description" name="description" rows="3" placeholder="Add more detail…">${task.description}</textarea>
        </div>

        <section class="task-form__section" aria-labelledby="tf-subtasks-heading">
          <div class="task-form__section-header">
            <h3 class="field__label" id="tf-subtasks-heading">Subtasks</h3>
            <span class="muted-text" data-subtask-summary></span>
          </div>
          <div class="progress progress--success" data-subtask-progress hidden><div class="progress__bar"></div></div>
          <ul role="list" class="subtasks" data-subtask-list></ul>
          <div class="subtask subtask--new">
            ${icon('plus')}
            <input class="input input--bare input--sm" data-subtask-new placeholder="Add a subtask and press Enter" aria-label="New subtask" autocomplete="off">
          </div>
        </section>

        <div class="field">
          <label class="field__label" for="tf-notes">Notes</label>
          <textarea class="textarea" id="tf-notes" name="notes" rows="4" placeholder="Scratch notes, links, feedback…">${task.notes}</textarea>
        </div>

        ${isEdit && linkedNotesMarkup(task)}
      </div>

      <aside class="task-form__side" aria-label="Task properties">
        <div class="field">
          <span class="field__label">Type</span>
          <div class="segmented segmented--block" role="radiogroup" aria-label="Type">
            ${TASK_KINDS.map((kind) => html`
              <label class="segmented__option">
                <input type="radio" name="kind" value="${kind.id}" ${kind.id === task.kind ? 'checked' : ''}>
                <span>${icon(kind.id === 'assignment' ? 'flag' : 'check-circle')}${kind.label}</span>
              </label>`)}
          </div>
        </div>
        ${boards.length > 1 && !readOnly && html`
          <div class="field">
            <label class="field__label" for="tf-board">Board</label>
            <select class="select" id="tf-board" name="boardId">${options(boards.map((board) => ({ id: board.id, label: board.name })), task.boardId)}</select>
          </div>`}
        <div class="field">
          <label class="field__label" for="tf-status">Status</label>
          <select class="select" id="tf-status" name="status">${statusOptions(task.boardId, task.status)}</select>
        </div>
        <div class="field">
          <label class="field__label" for="tf-priority">Priority</label>
          <select class="select" id="tf-priority" name="priority">${options(TASK_PRIORITIES, task.priority)}</select>
        </div>
        <div class="field">
          <label class="field__label" for="tf-due">Due date</label>
          <div class="field__row">
            <input class="input" type="date" id="tf-due" name="dueDate" value="${task.dueDate || ''}">
            <input class="input task-form__time" type="time" name="dueTime" value="${task.dueTime || ''}" aria-label="Due time (optional)">
          </div>
          <p class="field__error" data-error-for="dueTime"></p>
        </div>
        <div class="field">
          <label class="check-label" for="tf-calendar">
            <input type="checkbox" class="checkbox" id="tf-calendar" name="includeInCalendar"
              ${taskIncludedInCalendar(task) ? 'checked' : ''} aria-describedby="tf-calendar-hint">
            <span>Add to Calendar</span>
          </label>
          <p class="field__hint" id="tf-calendar-hint" data-calendar-hint></p>
        </div>
        <div class="field">
          <label class="field__label" for="tf-planned">Planned for <span class="optional">(planner)</span></label>
          <input class="input" type="date" id="tf-planned" name="plannedDate" value="${task.plannedDate || ''}">
        </div>
        <div class="field">
          <label class="field__label" for="tf-module">Module</label>
          <select class="select" id="tf-module" name="moduleId">
            <option value="">No module</option>
            ${modules.map((module) => html`<option value="${module.id}" ${module.id === task.moduleId ? 'selected' : ''}>${moduleLabel(module)}</option>`)}
          </select>
        </div>
        <div class="field">
          <label class="field__label" for="tf-project">Project / category</label>
          <input class="input" id="tf-project" name="project" value="${task.project}" list="${projectListId}" placeholder="e.g. Dissertation" autocomplete="off">
          <datalist id="${projectListId}">${allProjects().map((project) => html`<option value="${project}">`)}</datalist>
        </div>
        <div class="field">
          <span class="field__label">Tags</span>
          <div data-tag-mount></div>
        </div>
        ${isEdit && html`
          <dl class="task-form__meta">
            <div><dt>Created</dt><dd>${formatDateTimeStamp(task.createdAt)}</dd></div>
            <div><dt>Updated</dt><dd>${formatDateTimeStamp(task.updatedAt)}</dd></div>
            ${task.completedAt && html`<div><dt>Completed</dt><dd>${formatDateTimeStamp(task.completedAt)}</dd></div>`}
          </dl>`}
      </aside>
    </div>`;
  // A disabled fieldset makes every control inside read-only in one go.
  return readOnly ? html`<fieldset class="task-form__lock" disabled>${form}</fieldset>` : form;
}

/**
 * Opens the task detail/edit dialog.
 * @param {object} [options]
 * @param {object} [options.task] Existing task.
 * @param {object} [options.defaults] Prefill for new tasks ({ status, dueDate, plannedDate, moduleId, kind, title }).
 */
export function openTaskForm({ task = null, defaults = {}, onSaved } = {}) {
  const isEdit = Boolean(task);
  const readOnly = isEdit && isBoardArchived(task.boardId);
  const source = task || {
    title: defaults.title || '',
    description: '',
    kind: defaults.kind || 'task',
    includeInCalendar: typeof defaults.includeInCalendar === 'boolean' ? defaults.includeInCalendar : null,
    boardId: getBoard(defaults.boardId) && !isBoardArchived(defaults.boardId) ? defaults.boardId : defaultBoardId(),
    status: defaults.status || 'todo',
    priority: defaults.priority || getState().settings.defaultPriority,
    dueDate: defaults.dueDate || null,
    dueTime: null,
    plannedDate: defaults.plannedDate || null,
    moduleId: defaults.moduleId || null,
    project: defaults.project || '',
    tags: [],
    subtasks: [],
    notes: '',
  };
  let subtasks = source.subtasks.map((sub) => ({ ...sub }));
  const newTitle = defaults.kind === 'assignment' ? 'New assignment' : 'New task';

  const modal = openModal({
    title: isEdit ? 'Task details' : newTitle,
    size: 'xl',
    form: true,
    closeOnBackdrop: readOnly,
    className: 'modal--task',
    body: renderBody(source, { isEdit, readOnly }),
    footer: readOnly
      ? html`
        <span class="muted-text modal__hint modal__hint--archived">${icon('archive')}On the archived board “${getBoard(task.boardId)?.name}”. Restore the board to make changes.</span>
        <button type="button" class="btn btn--secondary" data-modal-close>Close</button>`
      : html`
        ${isEdit && html`<div class="modal__footer-start"><button type="button" class="btn btn--danger-ghost" data-action="delete">${icon('trash')}Delete</button></div>`}
        <span class="muted-text modal__hint"><kbd class="kbd">Ctrl</kbd> + <kbd class="kbd">Enter</kbd> to save</span>
        <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
        <button type="submit" class="btn btn--primary">${isEdit ? 'Save changes' : 'Create task'}</button>`,
    isDirty: () => dirty.isDirty(),
  });

  const { form } = modal;
  const dirty = trackDirty(form);
  const field = (name) => form.elements.namedItem(name);
  let calendarPreference = source.includeInCalendar ?? null;
  const refreshCalendarHint = () => {
    form.querySelector('[data-calendar-hint]').textContent = field('dueDate').value
      ? 'Uses the due date and time.'
      : 'Add a due date to show this on Calendar.';
  };
  form.addEventListener('input', refreshCalendarHint);
  const tagInput = mountTagInput(form.querySelector('[data-tag-mount]'), {
    tags: source.tags,
    suggestions: allTags(),
    onChange: dirty.markDirty,
  });
  submitOnModEnter(form);

  const renderSubtasks = () => {
    form.querySelector('[data-subtask-list]').innerHTML = subtasksMarkup(subtasks);
    const { done, total, percent } = subtaskProgress({ subtasks });
    form.querySelector('[data-subtask-summary]').textContent = total ? `${done} / ${total} completed` : '';
    const bar = form.querySelector('[data-subtask-progress]');
    bar.hidden = !total;
    bar.firstElementChild.style.setProperty('--value', percent);
  };

  const addSubtask = (input) => {
    const title = input.value.trim();
    if (!title) return;
    subtasks = [...subtasks, newSubtask(title)];
    input.value = '';
    dirty.markDirty();
    renderSubtasks();
  };

  form.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
    if (event.target.matches('[data-subtask-new]')) {
      event.preventDefault();
      addSubtask(event.target);
    } else if (event.target.matches('[data-subtask-title]')) {
      event.preventDefault();
      form.querySelector('[data-subtask-new]').focus();
    }
  });

  form.addEventListener('input', (event) => {
    const id = event.target.dataset.subtaskTitle;
    if (id) subtasks = subtasks.map((sub) => (sub.id === id ? { ...sub, title: event.target.value } : sub));
  });

  form.addEventListener('change', (event) => {
    if (event.target.name === 'includeInCalendar') calendarPreference = event.target.checked;
    refreshCalendarHint();
    // Each board names its columns, so the status choices follow the board.
    if (event.target.name === 'boardId') {
      const status = field('status');
      status.innerHTML = html`${statusOptions(event.target.value, status.value)}`.toString();
      return;
    }
    const id = event.target.dataset.subtaskToggle;
    if (!id) return;
    subtasks = subtasks.map((sub) => (sub.id === id ? { ...sub, done: event.target.checked } : sub));
    renderSubtasks();
    form.querySelector(`[data-subtask-toggle="${id}"]`)?.focus();
  });

  form.addEventListener('click', async (event) => {
    const remove = event.target.closest('[data-subtask-remove]');
    if (remove) {
      subtasks = subtasks.filter((sub) => sub.id !== remove.dataset.subtaskRemove);
      dirty.markDirty();
      renderSubtasks();
      form.querySelector('[data-subtask-new]').focus();
      return;
    }
    const noteButton = event.target.closest('[data-open-note]');
    if (noteButton && await modal.requestClose()) {
      navigate(`notes/${noteButton.dataset.openNote}`);
      return;
    }
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'new-note' && await modal.requestClose()) {
      const note = createNote({ title: `Notes: ${task.title}`, taskId: task.id, moduleId: task.moduleId });
      navigate(`notes/${note.id}`);
    } else if (action === 'delete') {
      const confirmed = await confirmDialog({
        title: 'Delete task?',
        message: `“${task.title}” will be permanently deleted.`,
        confirmLabel: 'Delete task',
      });
      if (!confirmed) return;
      const undo = deleteTask(task.id);
      dirty.reset();
      modal.close();
      undoToast('Task deleted', undo);
    }
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (readOnly) return;
    const pending = form.querySelector('[data-subtask-new]');
    if (pending.value.trim()) addSubtask(pending);

    const value = (name) => (field(name)?.value ?? '').trim();
    const errors = {};
    if (!value('title')) errors.title = 'Give the task a title.';
    if (value('dueTime') && !isValidISODate(value('dueDate'))) errors.dueTime = 'Add a due date to use a due time.';
    if (!applyErrors(form, errors)) return;

    const payload = {
      title: value('title'),
      description: field('description').value,
      kind: readRadio(form, 'kind') || 'task',
      includeInCalendar: calendarPreference,
      boardId: value('boardId') || source.boardId,
      status: value('status'),
      priority: value('priority'),
      dueDate: value('dueDate') || null,
      dueTime: isValidTime(value('dueTime')) ? value('dueTime') : null,
      plannedDate: value('plannedDate') || null,
      moduleId: value('moduleId') || null,
      project: value('project'),
      tags: tagInput.getTags(),
      subtasks: subtasks.filter((sub) => sub.title.trim()),
      notes: field('notes').value,
    };
    const saved = isEdit ? updateTask(task.id, payload) : createTask(payload);
    toast(isEdit ? 'Task updated' : `${payload.kind === 'assignment' ? 'Assignment' : 'Task'} created`);
    dirty.reset();
    modal.close();
    onSaved?.(saved);
  });

  renderSubtasks();
  refreshCalendarHint();
  return modal;
}
