// The Filters button and menu shared by the timetable and calendar headers:
// one compact control for the module and event-type filters, rather than a
// row of selects.

import { getState } from '../core/store.js';
import { html } from '../lib/html.js';
import { getModule, getModules, moduleLabel } from '../models/modules.js';
import { icon } from '../ui/icons.js';

/** Short labels for the module and type filters in use, e.g. ['CS2410', 'Lecture']. */
export function activeFilterLabels({ moduleId, typeId }, state = getState()) {
  const module = moduleId && getModule(moduleId);
  const type = typeId && state.eventTypes.find((item) => item.id === typeId);
  return [module && (module.code || module.name), type?.name].filter(Boolean);
}

/** The header button: "Filters", or a summary of what's filtered. Opens the menu via data-action="filter-menu". */
export function filterButton(active, { idleLabel }) {
  return html`
    <button type="button" class="btn btn--sm ${active.length ? 'btn--soft' : 'btn--ghost'} filter-button" data-action="filter-menu"
      aria-label="${active.length ? `Filters: ${active.join(', ')}` : idleLabel}">
      ${icon('filter')}${active.length ? active.join(' · ') : 'Filters'}
    </button>`;
}

/** Menu items for choosing a module and an event type. `onSelect(key, value)` applies a choice. */
export function moduleAndTypeItems({ moduleId, typeId }, onSelect, state = getState()) {
  const usedTypeIds = new Set(state.events.map((event) => event.typeId));
  const types = state.eventTypes.filter((type) => usedTypeIds.has(type.id) || type.id === typeId);
  return [
    { heading: 'Module' },
    { label: 'All modules', checked: !moduleId, onSelect: () => onSelect('moduleId', '') },
    ...getModules().map((module) => ({
      label: moduleLabel(module),
      swatch: module.colour,
      checked: moduleId === module.id,
      onSelect: () => onSelect('moduleId', module.id),
    })),
    { separator: true },
    { heading: 'Event type' },
    { label: 'All types', checked: !typeId, onSelect: () => onSelect('typeId', '') },
    ...types.map((type) => ({
      label: type.name,
      swatch: type.colour,
      checked: typeId === type.id,
      onSelect: () => onSelect('typeId', type.id),
    })),
  ];
}
