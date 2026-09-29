import { TASK_PRIORITIES, TASK_STATUSES, normaliseTask } from '../core/schema.js';
import { getState, insertItem, setState, updateItem } from '../core/store.js';
import { todayISO } from '../lib/dates.js';
import { compareValues, uid } from '../lib/utils.js';

const PRIORITY_RANK = Object.fromEntries(TASK_PRIORITIES.map((priority) => [priority.id, priority.rank]));

export function getTask(id) {
  return getState().tasks.find((task) => task.id === id) || null;
}

export function statusLabel(status) {
  return TASK_STATUSES.find((item) => item.id === status)?.label || status;
}

export function priorityLabel(priority) {
  return TASK_PRIORITIES.find((item) => item.id === priority)?.label || priority;
}

export function isDone(task) {
  return task.status === 'done';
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

function topOrderFor(status) {
  const orders = getState().tasks.filter((task) => task.status === status).map((task) => task.order);
  return orders.length ? Math.min(...orders) - 1000 : 1000;
}

export function createTask(input) {
  const status = input.status || 'todo';
  const task = normaliseTask({
    priority: getState().settings.defaultPriority,
    ...input,
    status,
    id: undefined,
    createdAt: undefined,
    updatedAt: undefined,
    completedAt: undefined,
    order: topOrderFor(status),
  });
  if (!task) throw new Error('A task needs a title.');
  return insertItem('tasks', task);
}

export function updateTask(id, changes) {
  return updateItem('tasks', id, (task) => {
    const next = { ...task, ...changes, id, createdAt: task.createdAt, updatedAt: new Date().toISOString() };
    // Record completion time only on the transition into "done".
    if (changes.status && changes.status !== task.status) {
      next.completedAt = changes.status === 'done' ? new Date().toISOString() : null;
      if (changes.order === undefined) next.order = topOrderFor(changes.status);
    }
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
  return getState().tasks.filter((task) => task.moduleId === moduleId);
}

export function openTasks(tasks = getState().tasks) {
  return tasks.filter((task) => !isDone(task));
}

/** Tasks relevant to a day: planned for it or due on it. */
export function tasksForDay(date, tasks = getState().tasks) {
  return tasks.filter((task) => task.plannedDate === date || task.dueDate === date);
}

/** Tasks due, planned or completed within the week, and how many are done. */
export function weekTaskStats(from, to, tasks = getState().tasks) {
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
