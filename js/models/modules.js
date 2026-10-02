import { nextAutoColour, normaliseModule } from '../core/schema.js';
import { getState, insertItem, setState, updateItem } from '../core/store.js';

export function getModules() {
  return [...getState().modules].sort((a, b) => a.name.localeCompare(b.name));
}

export function getModule(id) {
  if (!id) return null;
  return getState().modules.find((module) => module.id === id) || null;
}

/** A default colour that differs from the modules you already have. */
export function nextModuleColour() {
  return nextAutoColour(getState().modules.map((module) => module.colour));
}

export function moduleLabel(module) {
  return module.code ? `${module.code} · ${module.name}` : module.name;
}

export function createModule(input) {
  const module = normaliseModule({ colour: nextModuleColour(), ...input, id: undefined, createdAt: undefined, updatedAt: undefined });
  if (!module) throw new Error('A module needs a name.');
  return insertItem('modules', module);
}

export function updateModule(id, changes) {
  return updateItem('modules', id, (module) => normaliseModule({
    ...module,
    ...changes,
    id,
    createdAt: module.createdAt,
    updatedAt: new Date().toISOString(),
  }) || module);
}

/**
 * Deletes a module and its study progress. Linked tasks and notes are kept but
 * unlinked; linked events are either deleted or unlinked depending on `deleteEvents`.
 */
export function deleteModule(id, { deleteEvents = false } = {}) {
  const unlink = (item) => (item.moduleId === id ? { ...item, moduleId: null } : item);
  setState((state) => {
    const { [id]: _removed, ...progress } = state.progress;
    return {
      modules: state.modules.filter((module) => module.id !== id),
      events: deleteEvents
        ? state.events.filter((event) => event.moduleId !== id)
        : state.events.map(unlink),
      tasks: state.tasks.map(unlink),
      notes: state.notes.map(unlink),
      progress,
    };
  }, { collection: 'modules', type: 'remove', id });
}
