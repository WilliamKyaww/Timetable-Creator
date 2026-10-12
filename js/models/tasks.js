import { TASK_PRIORITIES, normaliseTask } from '../core/schema.js';
import { getState, insertItem, setState, updateItem } from '../core/store.js';
import { todayISO } from '../lib/dates.js';
import { compareValues, uid } from '../lib/utils.js';
import { defaultBoardId, getBoard } from './boards.js';

const PRIORITY_RANK = Object.fromEntries(TASK_PRIORITIES.map((priority) => [priority.id, priority.rank]));

export function getTask(id) {
  return getState().tasks.find((task) => task.id === id) || null;
}

let activeTasksCache = { tasks: null, boards: null, result: [] };

/**
 * Every task except those on archived boards. Pages outside the Tasks page
 * use this, so archiving a board takes its tasks out of the way everywhere.
 */
export function tasksOnActiveBoards(state = getState()) {
  if (activeTasksCache.tasks !== state.tasks || activeTasksCache.boards !== state.boards) {
    const archived = new Set(state.boards.filter((board) => board.archivedAt).map((board) => board.id));
    const result = archived.size ? state.tasks.filter((task) => !archived.has(task.boardId)) : state.tasks;
    activeTasksCache = { tasks: state.tasks, boards: state.boards, result };
  }
  return activeTasksCache.result;
}

export function priorityLabel(priority) {
  return TASK_PRIORITIES.find((item) => item.id === priority)?.label || priority;
}

export function isDone(task) {
  return task.status === 'done';
}

/** Assignments and ordinary tasks default to inclusion; an opt-out survives kind changes. */
export function taskIncludedInCalendar(task) {
  return task.includeInCalendar ?? true;
}

export function isOverdue(task, today = todayISO()) {
  return !isDone(task) && Boolean(task.dueDate) && task.dueDate < today;
}

export function subtaskProgress(task) {
  const total = task.subtasks.length;
  const done = task.subtasks.filter((subtask) => subtask.done).length;
  return { done, total, percent: total ? Math.round((done / total) * 100) : 0 };
}

/** Overdue first, then by due date, then by priority (most urgent first). */
export function compareByUrgency(a, b) {
  return compareValues(a.dueDate, b.dueDate)
    || PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority]
    || compareValues(a.dueTime, b.dueTime)
    || a.title.localeCompare(b.title);
}

export function compareByOrder(a, b) {
  return a.order - b.order || b.createdAt.localeCompare(a.createdAt);
}

function topOrderFor(boardId, status) {
  const orders = getState().tasks
    .filter((task) => task.boardId === boardId && task.status === status)
    .map((task) => task.order);
  return orders.length ? Math.min(...orders) - 1000 : 1000;
}

/** New tasks go on the requested board, or the default one when it's missing or archived. */
function boardForNewTask(boardId) {
  const board = getBoard(boardId);
  return board && !board.archivedAt ? board.id : defaultBoardId();
}

export function createTask(input) {
  const status = input.status || 'todo';
  const boardId = boardForNewTask(input.boardId);
  const task = normaliseTask({
    priority: getState().settings.defaultPriority,
    ...input,
    boardId,
    status,
    id: undefined,
    createdAt: undefined,
    updatedAt: undefined,
    completedAt: undefined,
    order: topOrderFor(boardId, status),
  });
  if (!task) throw new Error('A task needs a title.');
  return insertItem('tasks', task);
}

export function updateTask(id, changes) {
  return updateItem('tasks', id, (task) => {
    const next = { ...task, ...changes, id, createdAt: task.createdAt, updatedAt: new Date().toISOString() };
    const statusChanged = Boolean(changes.status) && changes.status !== task.status;
    const boardChanged = Boolean(changes.boardId) && changes.boardId !== task.boardId;
    // Record completion time only on the transition into "done".
    if (statusChanged) next.completedAt = changes.status === 'done' ? new Date().toISOString() : null;
    // A task moved to another column or board goes to the top of it.
    if ((statusChanged || boardChanged) && changes.order === undefined) next.order = topOrderFor(next.boardId, next.status);
    return normaliseTask(next) || task;
  });
}

export function setTaskStatus(id, status, order) {
  const changes = { status };
  if (order !== undefined) changes.order = order;
  return updateTask(id, changes);
}

export function toggleTaskDone(id) {
  const task = getTask(id);
  if (!task) return null;
  return setTaskStatus(id, isDone(task) ? 'todo' : 'done');
}

export function toggleSubtask(taskId, subtaskId) {
  const task = getTask(taskId);
  if (!task) return null;
  return updateTask(taskId, {
    subtasks: task.subtasks.map((sub) => (sub.id === subtaskId ? { ...sub, done: !sub.done } : sub)),
  });
}

export function newSubtask(title) {
  return { id: uid('sub'), title: title.trim(), done: false };
}

/** Deletes a task and unlinks its notes. Returns an undo function. */
export function deleteTask(id) {
  const task = getTask(id);
  if (!task) return () => {};
  const linkedNoteIds = new Set(getState().notes.filter((note) => note.taskId === id).map((note) => note.id));
  setState((state) => ({
    tasks: state.tasks.filter((item) => item.id !== id),
    notes: state.notes.map((note) => (note.taskId === id ? { ...note, taskId: null } : note)),
  }), { collection: 'tasks', type: 'remove', id });

  return () => setState((state) => ({
    tasks: [...state.tasks, task],
    notes: state.notes.map((note) => (linkedNoteIds.has(note.id) ? { ...note, taskId: id } : note)),
  }), { collection: 'tasks', type: 'insert', id });
}

export function tasksForModule(moduleId) {
  return tasksOnActiveBoards().filter((task) => task.moduleId === moduleId);
}

export function tasksOnBoard(boardId, tasks = getState().tasks) {
  return tasks.filter((task) => task.boardId === boardId);
}

export function openTasks(tasks = tasksOnActiveBoards()) {
  return tasks.filter((task) => !isDone(task));
}

/** Tasks relevant to a day: planned for it or due on it. */
export function tasksForDay(date, tasks = tasksOnActiveBoards()) {
  return tasks.filter((task) => task.plannedDate === date || task.dueDate === date);
}

/** Tasks due, planned or completed within the week, and how many are done. */
export function weekTaskStats(from, to, tasks = tasksOnActiveBoards()) {
  const inWeek = (iso) => Boolean(iso) && iso >= from && iso <= to;
  const relevant = tasks.filter((task) => inWeek(task.dueDate)
    || inWeek(task.plannedDate)
    || (task.completedAt && inWeek(task.completedAt.slice(0, 10))));
  const completed = relevant.filter(isDone).length;
  return {
    total: relevant.length,
    completed,
    remaining: relevant.length - completed,
    percent: relevant.length ? Math.round((completed / relevant.length) * 100) : 0,
  };
}

export function allProjects() {
  const { tasks, notes } = getState();
  return [...new Set([...tasks, ...notes].map((item) => item.project).filter(Boolean))].sort();
}

export function allTags() {
  const { tasks, notes } = getState();
  return [...new Set([...tasks, ...notes].flatMap((item) => item.tags))].sort();
}
