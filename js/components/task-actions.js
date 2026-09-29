// Behaviour shared by every place that renders tasks: toggling completion,
// opening details and the per-task options menu.

import { TASK_STATUSES } from '../core/schema.js';
import { addDays, todayISO } from '../lib/dates.js';
import { openTaskForm } from '../forms/task-form.js';
import {
  deleteTask, getTask, isDone, setTaskStatus, statusLabel, toggleTaskDone, updateTask,
} from '../models/tasks.js';
import { openMenu } from '../ui/menu.js';
import { confirmDialog } from '../ui/modal.js';
import { toast, undoToast } from '../ui/toast.js';

export function toggleTaskWithFeedback(id) {
  const before = getTask(id);
  if (!before) return;
  const task = toggleTaskDone(id);
  if (isDone(task)) {
    undoToast(`Completed “${task.title}”`, () => setTaskStatus(id, before.status, before.order));
  } else {
    toast('Task reopened', { type: 'info', duration: 2400 });
  }
}

export async function confirmDeleteTask(id) {
  const task = getTask(id);
  if (!task) return false;
  const confirmed = await confirmDialog({
    title: 'Delete task?',
    message: `“${task.title}” will be permanently deleted.`,
    confirmLabel: 'Delete task',
  });
  if (!confirmed) return false;
  undoToast('Task deleted', deleteTask(id));
  return true;
}

export function openTaskMenu(anchor, id) {
  const task = getTask(id);
  if (!task) return;
  const today = todayISO();
  openMenu(anchor, [
    { heading: 'Move to' },
    ...TASK_STATUSES.map((status) => ({
      label: status.label,
      checked: task.status === status.id,
      onSelect: () => {
        if (task.status === status.id) return;
        setTaskStatus(id, status.id);
        toast(`Moved to ${statusLabel(status.id)}`);
      },
    })),
    { separator: true },
    { label: 'Open details', icon: 'edit', onSelect: () => openTaskForm({ task: getTask(id) }) },
    task.plannedDate === today
      ? { label: 'Remove from today’s plan', icon: 'planner', onSelect: () => updateTask(id, { plannedDate: null }) }
      : { label: 'Plan for today', icon: 'planner', onSelect: () => { updateTask(id, { plannedDate: today }); toast('Added to today’s plan'); } },
    { label: 'Plan for tomorrow', icon: 'calendar', onSelect: () => { updateTask(id, { plannedDate: addDays(today, 1) }); toast('Planned for tomorrow'); } },
    { separator: true },
    { label: 'Delete task', icon: 'trash', danger: true, onSelect: () => confirmDeleteTask(id) },
  ], { label: `Options for ${task.title}` });
}

/** Wires completion checkboxes, detail buttons and option menus inside `root`. */
export function bindTaskActions(root) {
  root.addEventListener('change', (event) => {
    const id = event.target.dataset?.toggleTask;
    if (id) toggleTaskWithFeedback(id);
  });
  root.addEventListener('click', (event) => {
    const open = event.target.closest('[data-open-task]');
    if (open) {
      const task = getTask(open.dataset.openTask);
      if (task) openTaskForm({ task });
      return;
    }
    const remove = event.target.closest('[data-delete-task]');
    if (remove) {
      confirmDeleteTask(remove.dataset.deleteTask);
      return;
    }
    const menu = event.target.closest('[data-task-menu]');
    if (menu) openTaskMenu(menu, menu.dataset.taskMenu);
  });
}
