// "New" actions available from the top bar, keyboard shortcuts and search.

import { currentRoute, navigate } from '../core/router.js';
import { openEventForm } from '../forms/event-form.js';
import { openModuleForm } from '../forms/module-form.js';
import { openTaskForm } from '../forms/task-form.js';
import { createNote } from '../models/notes.js';
import { openMenu } from './menu.js';

/** Prefills the current module when creating something from a module page. */
function contextDefaults() {
  const { name, params } = currentRoute();
  return name === 'modules' && params[0] ? { moduleId: params[0] } : {};
}

export const CREATE_ACTIONS = [
  {
    id: 'class',
    label: 'Class',
    icon: 'timetable',
    shortcut: 'C',
    run: () => openEventForm({ defaults: { ...contextDefaults(), category: 'university', repeat: 'weekly' } }),
  },
  {
    id: 'event',
    label: 'Event (study, gym, social…)',
    icon: 'calendar',
    shortcut: 'E',
    run: () => openEventForm({ defaults: { category: 'personal', repeat: 'none' } }),
  },
  {
    id: 'task',
    label: 'Task',
    icon: 'check-circle',
    shortcut: 'N',
    run: () => openTaskForm({ defaults: contextDefaults() }),
  },
  {
    id: 'assignment',
    label: 'Assignment or deadline',
    icon: 'flag',
    run: () => openTaskForm({ defaults: { ...contextDefaults(), kind: 'assignment', priority: 'high' } }),
  },
  {
    id: 'note',
    label: 'Note',
    icon: 'notes',
    run: () => {
      const note = createNote({ ...contextDefaults(), title: 'Untitled note' });
      navigate(`notes/${note.id}`);
    },
  },
  {
    id: 'module',
    label: 'Module',
    icon: 'modules',
    run: () => openModuleForm({ onSaved: (module) => navigate(`modules/${module.id}`) }),
  },
];

export function runCreateAction(id) {
  CREATE_ACTIONS.find((action) => action.id === id)?.run();
}

export function openQuickAddMenu(anchor) {
  openMenu(anchor, [
    { heading: 'Create new' },
    ...CREATE_ACTIONS.map((action) => ({
      label: action.label,
      icon: action.icon,
      hint: action.shortcut,
      onSelect: action.run,
    })),
  ], { label: 'Create new' });
}
