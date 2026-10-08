// Task boards. Each profile has one or more boards and every task belongs to
// one. A board has its own name and its own names for the four columns; the
// statuses underneath stay the same, so renaming a column never moves a task.
//
// Archived boards are read-only, and their tasks are left out of the rest of
// the app (dashboard, calendar, planner, modules, search) until restored.
// There is always at least one active board for new tasks to go to.

import { TASK_STATUSES, normaliseBoard } from '../core/schema.js';
import { getState, insertItem, setState } from '../core/store.js';
import { getPref, setPref } from '../core/ui-prefs.js';

const DEFAULT_COLUMNS = TASK_STATUSES.map((status) => ({ id: status.id, name: status.label }));
// The board last shown on the Tasks page, per profile: { [profileId]: boardId }.
const SELECTED_PREF = 'tasks.boards';

export function getBoards() {
  return getState().boards;
}

export function getBoard(id) {
  return getState().boards.find((board) => board.id === id) || null;
}

export function activeBoards() {
  return getBoards().filter((board) => !board.archivedAt);
}

export function archivedBoards() {
  return getBoards().filter((board) => board.archivedAt);
}

export function isBoardArchived(id) {
  return Boolean(getBoard(id)?.archivedAt);
}

/** True when this is the only board new tasks could go to, so it can't be archived or deleted. */
export function isLastActiveBoard(id) {
  const active = activeBoards();
  return active.length === 1 && active[0].id === id;
}

/** The board's columns, one per status: [{ id: 'todo', name: 'To do' }, …]. */
export function boardColumns(boardId) {
  return getBoard(boardId)?.columns || DEFAULT_COLUMNS;
}

/** What a board calls a status, e.g. 'In progress' for 'doing'. */
export function columnName(boardId, status) {
  return boardColumns(boardId).find((column) => column.id === status)?.name || status;
}

export function defaultColumnName(status) {
  return DEFAULT_COLUMNS.find((column) => column.id === status)?.name || status;
}

/** The board shown on the Tasks page. It can be archived (shown read-only). */
export function selectedBoard() {
  const id = getPref(SELECTED_PREF, {})[getState().activeProfileId];
  return getBoard(id) || activeBoards()[0];
}

export function selectBoard(id) {
  setPref(SELECTED_PREF, { ...getPref(SELECTED_PREF, {}), [getState().activeProfileId]: id });
}

/** Where new tasks go: the board on the Tasks page, or the first active board while that one is archived. */
export function defaultBoardId() {
  const board = selectedBoard();
  return board && !board.archivedAt ? board.id : activeBoards()[0].id;
}

/** An error message for a board name, or '' when it's fine. Names are unique, ignoring case. */
export function boardNameError(name, exceptId = null) {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return 'Give the board a name.';
  const clash = getBoards().find((board) => board.id !== exceptId && board.name.toLowerCase() === wanted);
  if (!clash) return '';
  return clash.archivedAt ? 'An archived board already has that name.' : 'Another board already has that name.';
}

/** An error message for a column name, or '' when it's fine. An empty name means the default. */
export function columnNameError(boardId, status, name) {
  const wanted = (name.trim() || defaultColumnName(status)).toLowerCase();
  const clash = boardColumns(boardId).some((column) => column.id !== status && column.name.toLowerCase() === wanted);
  return clash ? 'Another column on this board already has that name.' : '';
}

function changeBoard(id, changes, label) {
  setState((state) => ({
    boards: state.boards.map((board) => (board.id === id
      ? normaliseBoard({ ...board, ...changes, id, updatedAt: new Date().toISOString() })
      : board)),
  }), { collection: 'boards', type: 'update', id, label });
}

export function createBoard(name) {
  return insertItem('boards', normaliseBoard({ name }));
}

export function renameBoard(id, name) {
  const board = getBoard(id);
  if (!board || board.name === name.trim()) return;
  changeBoard(id, { name }, `Renamed board “${board.name}” to “${name.trim()}”`);
}

/** Renames one column; an empty name restores the default. Returns the name it ended up with. */
export function renameColumn(boardId, status, name) {
  const board = getBoard(boardId);
  if (!board) return null;
  const before = columnName(boardId, status);
  const after = name.trim() || defaultColumnName(status);
  if (after !== before) {
    const columns = board.columns.map((column) => (column.id === status ? { ...column, name: after } : column));
    changeBoard(boardId, { columns }, `Renamed column “${before}” to “${after}”`);
  }
  return after;
}

export function archiveBoard(id) {
  const board = getBoard(id);
  if (!board || board.archivedAt || isLastActiveBoard(id)) return false;
  changeBoard(id, { archivedAt: new Date().toISOString() }, `Archived board “${board.name}”`);
  return true;
}

export function restoreBoard(id) {
  const board = getBoard(id);
  if (!board?.archivedAt) return false;
  changeBoard(id, { archivedAt: null }, `Restored board “${board.name}”`);
  return true;
}

/**
 * Permanently deletes a board and its tasks, unlinking any notes from those
 * tasks. Returns an undo function, or null when the board can't be deleted.
 */
export function deleteBoard(id) {
  const { boards, tasks, notes } = getState();
  const index = boards.findIndex((board) => board.id === id);
  const board = boards[index];
  if (!board || isLastActiveBoard(id)) return null;
  const removed = tasks.filter((task) => task.boardId === id);
  const removedIds = new Set(removed.map((task) => task.id));
  const noteLinks = new Map(notes.filter((note) => removedIds.has(note.taskId)).map((note) => [note.id, note.taskId]));

  setState((state) => ({
    boards: state.boards.filter((item) => item.id !== id),
    tasks: state.tasks.filter((task) => task.boardId !== id),
    notes: state.notes.map((note) => (noteLinks.has(note.id) ? { ...note, taskId: null } : note)),
  }), { collection: 'boards', type: 'remove', id });

  return () => setState((state) => {
    const restored = [...state.boards];
    restored.splice(Math.min(index, restored.length), 0, board);
    return {
      boards: restored,
      tasks: [...state.tasks, ...removed],
      notes: state.notes.map((note) => (noteLinks.has(note.id) ? { ...note, taskId: noteLinks.get(note.id) } : note)),
    };
  }, { collection: 'boards', type: 'insert', id });
}
