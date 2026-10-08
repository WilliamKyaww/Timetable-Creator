// Board switcher for the Tasks page: a button showing the current board, a
// menu to switch or add boards, the board's own options (rename, archive,
// delete) and the dialogs behind them, including the list of archived boards.

import { refreshView } from '../core/router.js';
import { BOARD_NAME_MAX } from '../core/schema.js';
import { subscribe } from '../core/store.js';
import { formatDate, toISODate } from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { pluralise } from '../lib/utils.js';
import {
  activeBoards, archiveBoard, archivedBoards, boardNameError, createBoard, deleteBoard, getBoard, isLastActiveBoard,
  renameBoard, restoreBoard, selectBoard, selectedBoard,
} from '../models/boards.js';
import { isDone, tasksOnBoard } from '../models/tasks.js';
import { applyErrors, submitOnModEnter, trackDirty } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { openMenu } from '../ui/menu.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { toast, undoToast } from '../ui/toast.js';

const LAST_BOARD_HINT = 'Only active board';

function showBoard(id) {
  selectBoard(id);
  refreshView();
}

/** After the board on screen is archived, show the first active board instead. */
function leaveBoard(id) {
  if (selectedBoard().id === id) showBoard(activeBoards()[0].id);
}

function taskSummary(boardId) {
  const tasks = tasksOnBoard(boardId);
  const open = tasks.filter((task) => !isDone(task)).length;
  if (!tasks.length) return 'No tasks';
  return open ? `${pluralise(tasks.length, 'task')}, ${open} open` : `${pluralise(tasks.length, 'task')}, all done`;
}

/** The board name button and its options button, for the Tasks page header. */
export function boardSwitcher(board) {
  return html`
    <div class="board-switcher">
      <button type="button" class="board-switch" data-action="board-menu" data-focus-key="board-switch"
        aria-label="Board: ${board.name}${board.archivedAt ? ' (archived)' : ''}. Switch board" title="Switch board">
        ${icon(board.archivedAt ? 'archive' : 'board')}
        <span class="board-switch__name">${board.name}</span>
        ${icon('chevron-down', { className: 'board-switch__chevron' })}
      </button>
      ${board.archivedAt && html`<span class="badge badge--muted">${icon('archive')}Archived</span>`}
      <button type="button" class="icon-btn icon-btn--sm" data-action="board-options" data-focus-key="board-options"
        aria-label="Options for board “${board.name}”" title="Board options">${icon('more')}</button>
    </div>`;
}

export function openBoardMenu(anchor) {
  const current = selectedBoard();
  const archived = archivedBoards();
  openMenu(anchor, [
    { heading: 'Switch board' },
    ...activeBoards().map((board) => ({
      label: board.name,
      icon: 'board',
      checked: board.id === current.id,
      onSelect: () => board.id !== current.id && showBoard(board.id),
    })),
    { separator: true },
    { label: 'New board…', icon: 'plus', onSelect: () => openBoardForm() },
    archived.length > 0 && {
      label: 'Archived boards',
      icon: 'archive',
      hint: String(archived.length),
      onSelect: () => openArchivedBoards(),
    },
  ].filter(Boolean), { label: 'Boards', align: 'start' });
}

/** Rename, archive or delete the board. An archived board can only be restored or deleted. */
export function openBoardOptions(anchor, board) {
  const isLast = isLastActiveBoard(board.id);
  const items = board.archivedAt
    ? [
      { label: 'Restore board', icon: 'restore', onSelect: () => restoreBoardWithFeedback(board.id) },
      { separator: true },
      { label: 'Delete board…', icon: 'trash', danger: true, onSelect: () => confirmDeleteBoard(board.id) },
    ]
    : [
      { label: 'Rename board…', icon: 'edit', onSelect: () => openBoardForm({ board }) },
      { separator: true },
      {
        label: 'Archive board…', icon: 'archive', disabled: isLast, hint: isLast ? LAST_BOARD_HINT : '',
        onSelect: () => confirmArchiveBoard(board.id),
      },
      {
        label: 'Delete board…', icon: 'trash', danger: !isLast, disabled: isLast, hint: isLast ? LAST_BOARD_HINT : '',
        onSelect: () => confirmDeleteBoard(board.id),
      },
    ];
  openMenu(anchor, items, { label: `Options for ${board.name}` });
}

/** Create a board, or rename an existing one. */
export function openBoardForm({ board = null } = {}) {
  const isEdit = Boolean(board);
  const modal = openModal({
    title: isEdit ? 'Rename board' : 'New board',
    subtitle: isEdit ? '' : 'Keep separate lists apart, e.g. coursework, your dissertation and a part-time job. Each board has its own columns.',
    form: true,
    size: 'sm',
    closeOnBackdrop: false,
    body: html`
      <div class="field">
        <label class="field__label" for="bf-name">Name</label>
        <input class="input" id="bf-name" name="name" value="${board?.name || ''}" placeholder="e.g. Dissertation"
          autocomplete="off" autofocus maxlength="${BOARD_NAME_MAX}">
        <p class="field__error" data-error-for="name"></p>
      </div>`,
    footer: html`
      <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
      <button type="submit" class="btn btn--primary">${isEdit ? 'Save' : 'Create board'}</button>`,
    isDirty: () => dirty.isDirty(),
  });

  const { form } = modal;
  const dirty = trackDirty(form);
  submitOnModEnter(form);
  if (isEdit) form.elements.namedItem('name').select();

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = form.elements.namedItem('name').value.trim();
    const error = boardNameError(name, board?.id);
    if (!applyErrors(form, error ? { name: error } : {})) return;
    dirty.reset();
    modal.close();
    if (isEdit) {
      if (name === board.name) return;
      renameBoard(board.id, name);
      toast('Board renamed');
    } else {
      const created = createBoard(name);
      showBoard(created.id);
      toast(`Created board “${created.name}”`);
    }
  });
  return modal;
}

export async function confirmArchiveBoard(id) {
  const board = getBoard(id);
  if (!board || isLastActiveBoard(id)) return false;
  const count = tasksOnBoard(id).length;
  const confirmed = await confirmDialog({
    title: `Archive “${board.name}”?`,
    message: `${count ? `Its ${pluralise(count, 'task')} will` : 'It will'} be hidden from the dashboard, calendar, planner, module pages and search, and the board becomes read-only. Nothing is deleted: you can restore it any time from Archived boards.`,
    confirmLabel: 'Archive board',
    tone: 'primary',
  });
  if (!confirmed || !archiveBoard(id)) return false;
  leaveBoard(id);
  undoToast(`Archived “${board.name}”`, () => {
    restoreBoard(id);
    showBoard(id);
  });
  return true;
}

export function restoreBoardWithFeedback(id) {
  const board = getBoard(id);
  if (!board || !restoreBoard(id)) return;
  toast(`Restored “${board.name}”`, { action: { label: 'Show', onClick: () => showBoard(id) } });
}

export async function confirmDeleteBoard(id) {
  const board = getBoard(id);
  if (!board || isLastActiveBoard(id)) return false;
  const tasks = tasksOnBoard(id);
  const open = tasks.filter((task) => !isDone(task)).length;
  const confirmed = await confirmDialog({
    title: `Delete “${board.name}”?`,
    message: tasks.length
      ? `This permanently deletes the board and its ${pluralise(tasks.length, 'task')}${open ? ` (${open} still open)` : ''}. Notes linked to those tasks are kept.${board.archivedAt ? '' : ' To keep the tasks but get them out of the way, archive the board instead.'}`
      : 'This permanently deletes the board. It has no tasks.',
    confirmLabel: tasks.length ? `Delete board and ${pluralise(tasks.length, 'task')}` : 'Delete board',
    requireText: tasks.length ? board.name : '',
  });
  if (!confirmed) return false;
  const undo = deleteBoard(id);
  if (!undo) return false;
  undoToast(`Deleted board “${board.name}”`, undo);
  return true;
}

function archivedListMarkup() {
  const boards = archivedBoards();
  if (!boards.length) {
    return html`
      <div class="empty empty--compact">
        <div class="empty__icon">${icon('archive')}</div>
        <p class="empty__title">No archived boards</p>
        <p class="empty__text">Archive a board from its options menu to put it away without deleting it.</p>
      </div>`;
  }
  return html`
    <ul role="list" class="board-list">
      ${boards.map((board) => html`
        <li class="board-row">
          <span class="board-row__icon">${icon('archive')}</span>
          <div class="board-row__text">
            <strong>${board.name}</strong>
            <small>${taskSummary(board.id)} · Archived ${formatDate(toISODate(new Date(board.archivedAt)))}</small>
          </div>
          <div class="board-row__actions">
            <button type="button" class="btn btn--sm btn--ghost" data-board-view="${board.id}" data-focus-key="view-${board.id}">View</button>
            <button type="button" class="btn btn--sm btn--secondary" data-board-restore="${board.id}" data-focus-key="restore-${board.id}">${icon('restore')}Restore</button>
            <button type="button" class="icon-btn icon-btn--sm" data-board-delete="${board.id}" data-focus-key="delete-${board.id}"
              aria-label="Delete ${board.name}" title="Delete board">${icon('trash')}</button>
          </div>
        </li>`)}
    </ul>`;
}

/** Lists archived boards with View, Restore and Delete. Stays in sync with undo and other changes while open. */
export function openArchivedBoards() {
  let unsubscribe = () => {};
  const modal = openModal({
    title: 'Archived boards',
    subtitle: 'Archived boards are read-only, and their tasks stay out of the rest of the app until you restore them.',
    size: 'md',
    body: archivedListMarkup(),
    footer: html`<button type="button" class="btn btn--secondary" data-modal-close>Close</button>`,
    onClose: () => unsubscribe(),
  });
  const render = () => {
    renderPreservingFocus(modal.body, archivedListMarkup().toString());
    // A removed row takes focus with it; keep it inside the dialog.
    if (!modal.panel.contains(document.activeElement)) modal.panel.querySelector('[data-modal-close]').focus();
  };
  unsubscribe = subscribe(render);

  modal.body.addEventListener('click', (event) => {
    const view = event.target.closest('[data-board-view]');
    if (view) {
      modal.close();
      showBoard(view.dataset.boardView);
      return;
    }
    const restore = event.target.closest('[data-board-restore]');
    if (restore) {
      restoreBoardWithFeedback(restore.dataset.boardRestore);
      return;
    }
    const remove = event.target.closest('[data-board-delete]');
    if (remove) confirmDeleteBoard(remove.dataset.boardDelete);
  });
  return modal;
}
