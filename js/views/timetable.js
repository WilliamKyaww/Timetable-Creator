// Weekly timetable: classes only, or the full schedule filtered by category.

import { fmtMinutes } from '../core/format.js';
import { navigate } from '../core/router.js';
import { getState } from '../core/store.js';
import { CLASS_GROUP, EVENT_TYPE_GROUPS } from '../core/schema.js';
import { getPref, setPref } from '../core/ui-prefs.js';
import {
  addDays, formatDate, minutesToTime, todayISO, weekDates, weekdayIndex, weekdayKey, startOfWeek,
} from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { openEventDetails } from '../components/event-details.js';
import { openModuleColourMenu } from '../components/module-colour.js';
import { profileSwitcherButton } from '../components/profile-switcher.js';
import { teachingWeekBadge } from '../components/week-badge.js';
import {
  attachTimeGrid, fitHourHeight, renderTimeGrid, scrollToWorkingHours, updateNowLines,
} from '../components/time-grid.js';
import { openEventForm } from '../forms/event-form.js';
import { openModuleForm } from '../forms/module-form.js';
import {
  eventGroup, getEvent, getEventType, groupsInUse, isClass, isRecurring, moveEvent, restoreEvent,
} from '../models/events.js';
import { getModule, getModules, moduleLabel } from '../models/modules.js';
import { expandOccurrences } from '../models/occurrences.js';
import { icon } from '../ui/icons.js';
import { openMenu } from '../ui/menu.js';
import { undoToast } from '../ui/toast.js';

let el = null;
let weekStart = null;
let renderedDay = null;
let hourHeight = null;
let resizeObserver = null;
// "Fit to screen" squeezes the whole day into the visible height (no scrolling).
let fitMode = getPref('timetable.fit', false);
const FIT_MIN_HOUR_PX = 12;

const fitOptions = () => (fitMode ? { min: FIT_MIN_HOUR_PX } : {});
const ALL_GROUPS = EVENT_TYPE_GROUPS.map((group) => group.id);
const SCOPES = [
  { id: 'classes', label: 'Classes only', icon: 'cap' },
  { id: 'full', label: 'Full schedule', icon: 'layers' },
];
const filters = {
  moduleId: getPref('timetable.moduleId', ''),
  typeId: getPref('timetable.typeId', ''),
  scope: getPref('timetable.scope', 'full'),
  categories: new Set(getPref('timetable.categories', ALL_GROUPS).filter((id) => ALL_GROUPS.includes(id))),
};

function saveCategories() {
  setPref('timetable.categories', [...filters.categories]);
}

function visibleDays() {
  const { settings } = getState();
  const days = weekDates(weekStart, settings.weekStartsOn);
  if (settings.showWeekends) return days;
  return days.filter((date) => ![0, 6].includes(weekdayIndex(date)));
}

function matchesFilters(event) {
  const group = eventGroup(event);
  if (filters.scope === 'classes' ? group !== CLASS_GROUP : !filters.categories.has(group)) return false;
  if (filters.moduleId && event.moduleId !== filters.moduleId) return false;
  if (filters.typeId && event.typeId !== filters.typeId) return false;
  return true;
}

/** Filters can point at modules or types that don't exist in the current profile. */
function sanitiseFilters(state) {
  if (filters.moduleId && !state.modules.some((module) => module.id === filters.moduleId)) filters.moduleId = '';
  if (filters.typeId && !state.eventTypes.some((type) => type.id === filters.typeId)) filters.typeId = '';
}

/** Category chips (full schedule only) and the module colour legend, on one row. */
function renderFilterStrip(state) {
  const modules = getModules().filter((module) => state.events.some((event) => event.moduleId === module.id));
  const groups = groupsInUse(state);
  const showCategories = filters.scope === 'full' && groups.length > 1;
  const allSelected = groups.every((group) => filters.categories.has(group.id));
  return html`
    <div class="filter-strip">
      ${showCategories && html`
        <div class="chip-row" role="group" aria-label="Categories to show">
          <button type="button" class="chip" data-category="all" aria-pressed="${String(allSelected)}">All</button>
          ${groups.map((group) => html`
            <button type="button" class="chip" data-category="${group.id}" aria-pressed="${String(filters.categories.has(group.id))}" title="${group.hint}">
              ${icon(group.icon)}${group.label}
            </button>`)}
        </div>`}
      ${showCategories && modules.length > 0 && html`<span class="filter-strip__divider" aria-hidden="true"></span>`}
      ${modules.length > 0 && html`
        <div class="module-legend" role="group" aria-label="Modules — click to change colour or filter">
          ${modules.map((module) => html`
            <button type="button" class="legend-chip ${filters.moduleId === module.id ? 'is-active' : ''}" data-legend="${module.id}"
              title="${module.name}: change colour or show only this module" aria-label="${module.name}: change colour or filter">
              <span class="legend-chip__dot" style="--dot: ${module.colour}"></span>
              ${module.code ? html`<strong>${module.code}</strong>` : html`<span>${module.name}</span>`}
            </button>`)}
        </div>`}
      <span class="toolbar__spacer"></span>
      ${filterButton(state)}
    </div>`;
}

/** Module and event-type filters live in one menu to keep the header compact. */
function filterButton(state) {
  const module = filters.moduleId && getModule(filters.moduleId);
  const type = filters.typeId && state.eventTypes.find((item) => item.id === filters.typeId);
  const active = [module && (module.code || module.name), type?.name].filter(Boolean);
  return html`
    <button type="button" class="btn btn--sm ${active.length ? 'btn--soft' : 'btn--ghost'} filter-button" data-action="filter-menu"
      aria-label="${active.length ? `Filters: ${active.join(', ')}` : 'Filter by module or event type'}">
      ${icon('filter')}${active.length ? active.join(' · ') : 'Filters'}
    </button>`;
}

function setFilter(key, value) {
  filters[key] = value;
  setPref(`timetable.${key}`, value);
  render();
}

function openFilterMenu(anchor) {
  const state = getState();
  const usedTypeIds = new Set(state.events.map((event) => event.typeId));
  const types = state.eventTypes.filter((type) => usedTypeIds.has(type.id));
  openMenu(anchor, [
    { heading: 'Module' },
    { label: 'All modules', checked: !filters.moduleId, onSelect: () => setFilter('moduleId', '') },
    ...getModules().map((module) => ({
      label: moduleLabel(module),
      swatch: module.colour,
      checked: filters.moduleId === module.id,
      onSelect: () => setFilter('moduleId', module.id),
    })),
    { separator: true },
    { heading: 'Event type' },
    { label: 'All types', checked: !filters.typeId, onSelect: () => setFilter('typeId', '') },
    ...types.map((type) => ({
      label: type.name,
      swatch: type.colour,
      checked: filters.typeId === type.id,
      onSelect: () => setFilter('typeId', type.id),
    })),
  ], { label: 'Filters' });
}

/** The type a new event gets when added from the grid, based on what is being shown. */
function defaultTypeId() {
  if (filters.typeId) return filters.typeId;
  if (filters.scope === 'classes' || filters.categories.has(CLASS_GROUP)) return getEventType('lecture') ? 'lecture' : undefined;
  const group = EVENT_TYPE_GROUPS.find((item) => filters.categories.has(item.id));
  return getState().eventTypes.find((type) => type.group === group?.id)?.id;
}

function openLegendMenu(anchor, moduleId) {
  const module = getModule(moduleId);
  if (!module) return;
  const isFiltered = filters.moduleId === moduleId;
  openModuleColourMenu(anchor, moduleId, {
    extraItems: [
      { separator: true },
      {
        label: isFiltered ? 'Show all modules' : 'Show only this module',
        icon: 'filter',
        onSelect: () => {
          filters.moduleId = isFiltered ? '' : moduleId;
          setPref('timetable.moduleId', filters.moduleId);
          render();
        },
      },
      { label: 'Open module page', icon: 'modules', onSelect: () => navigate(`modules/${moduleId}`) },
      { label: 'Edit module…', icon: 'edit', onSelect: () => openModuleForm({ module: getModule(moduleId) }) },
    ],
  });
}

function weekLabel(days) {
  const first = days[0];
  const last = days[days.length - 1];
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  const start = formatDate(first, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' });
  return `${start} – ${formatDate(last, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

function render() {
  if (!el) return;
  const state = getState();
  sanitiseFilters(state);
  const days = visibleDays();
  const events = state.events.filter(matchesFilters);
  const occurrences = expandOccurrences(events, days[0], days[days.length - 1]);
  const classCount = state.events.filter((event) => isClass(event, state)).length;
  const isCurrentWeek = days.includes(todayISO());
  const filtered = filters.moduleId || filters.typeId || filters.scope === 'classes'
    || groupsInUse(state).some((group) => !filters.categories.has(group.id));
  renderedDay = todayISO();

  renderPreservingFocus(el, html`
    <header class="calendar-bar">
      <div class="toolbar__group">
        <button type="button" class="icon-btn icon-btn--bordered" data-action="prev" aria-label="Previous week" title="Previous week (←)">${icon('chevron-left')}</button>
        <button type="button" class="btn btn--secondary" data-action="today">${isCurrentWeek ? 'This week' : 'Go to this week'}</button>
        <button type="button" class="icon-btn icon-btn--bordered" data-action="next" aria-label="Next week" title="Next week (→)">${icon('chevron-right')}</button>
      </div>
      <h1 class="calendar-bar__title" tabindex="-1" aria-live="polite"><span class="sr-only">Timetable: </span>${weekLabel(days)}</h1>
      ${teachingWeekBadge(days)}
      <span class="toolbar__spacer"></span>
      <div class="segmented" role="group" aria-label="Timetable view">
        ${SCOPES.map((scope) => html`
          <button type="button" data-scope="${scope.id}" aria-pressed="${String(filters.scope === scope.id)}">${icon(scope.icon)}${scope.label}</button>`)}
      </div>
      <button type="button" class="icon-btn icon-btn--bordered fit-toggle" data-action="toggle-fit" aria-pressed="${String(fitMode)}"
        aria-label="Fit the whole day on screen" title="${fitMode ? 'Normal size (scroll)' : 'Fit the whole day on screen'}">${icon(fitMode ? 'unfold' : 'fold')}</button>
      <div class="calendar-bar__actions">
        ${profileSwitcherButton()}
        <button type="button" class="btn btn--primary" data-action="add">${icon('plus')}Add class</button>
      </div>
    </header>

    ${renderFilterStrip(state)}

    ${state.events.length === 0 && html`
      <div class="inline-banner">
        <span class="inline-banner__icon">${icon('sparkles')}</span>
        <div>
          <strong>Your timetable is empty.</strong>
          <span>Add your first class, or click any time slot below.</span>
        </div>
        <button type="button" class="btn btn--sm btn--primary" data-action="add">${icon('plus')}Add class</button>
      </div>`}
    ${state.events.length > 0 && occurrences.length === 0 && html`
      <div class="inline-banner inline-banner--muted">
        <span class="inline-banner__icon">${icon('info')}</span>
        <div>${filtered ? 'Nothing matches these filters this week.' : `No ${classCount ? 'classes' : 'events'} this week.`}</div>
        ${filtered && html`<button type="button" class="btn btn--sm btn--secondary" data-action="clear-filters">Show everything</button>`}
      </div>`}

    ${renderTimeGrid({ days, occurrences, hourHeight, compact: fitMode })}
  `.toString());
  hourHeight = fitHourHeight(el, fitOptions()) ?? hourHeight;
}

function goToWeek(date) {
  weekStart = startOfWeek(date, getState().settings.weekStartsOn);
  render();
}

function handleClick(event) {
  const legend = event.target.closest('[data-legend]');
  if (legend) {
    openLegendMenu(legend, legend.dataset.legend);
    return;
  }
  const scope = event.target.closest('[data-scope]');
  if (scope) {
    filters.scope = scope.dataset.scope;
    setPref('timetable.scope', filters.scope);
    render();
    return;
  }
  const category = event.target.closest('[data-category]');
  if (category) {
    const id = category.dataset.category;
    if (id === 'all') {
      // "All" toggles: select every category, or clear them all if already selected.
      const allSelected = groupsInUse(getState()).every((group) => filters.categories.has(group.id));
      if (allSelected) filters.categories.clear();
      else ALL_GROUPS.forEach((group) => filters.categories.add(group));
    } else if (filters.categories.has(id)) filters.categories.delete(id);
    else filters.categories.add(id);
    saveCategories();
    render();
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action } = button.dataset;
  if (action === 'prev') goToWeek(addDays(weekStart, -7));
  else if (action === 'next') goToWeek(addDays(weekStart, 7));
  else if (action === 'today') {
    goToWeek(todayISO());
    scrollToWorkingHours(el, { preferNow: false });
  } else if (action === 'toggle-fit') {
    fitMode = !fitMode;
    setPref('timetable.fit', fitMode);
    hourHeight = null;
    render();
    if (!fitMode) scrollToWorkingHours(el, { preferNow: false });
  } else if (action === 'filter-menu') {
    openFilterMenu(button);
  } else if (action === 'add') {
    openEventForm({ defaults: { category: 'university', repeat: 'weekly', referenceDate: weekStart, moduleId: filters.moduleId, typeId: filters.typeId } });
  } else if (action === 'clear-filters') {
    filters.moduleId = '';
    filters.typeId = '';
    filters.scope = 'full';
    ALL_GROUPS.forEach((group) => filters.categories.add(group));
    setPref('timetable.moduleId', '');
    setPref('timetable.typeId', '');
    setPref('timetable.scope', 'full');
    saveCategories();
    render();
  }
}

function handleMove({ eventId, date, startMin, endMin }) {
  const before = getEvent(eventId);
  if (!before) return;
  moveEvent(eventId, { date, startMin, endMin });
  const when = `${formatDate(date, { weekday: 'short' })} ${fmtMinutes(startMin)}–${fmtMinutes(endMin)}`;
  undoToast(isRecurring(before) ? `Moved every week to ${when}` : `Moved to ${when}`, () => restoreEvent(before));
}

export default {
  title: 'Timetable',

  mount(container) {
    el = document.createElement('div');
    el.className = 'view view--fill timetable-view';
    container.append(el);
    weekStart = startOfWeek(todayISO(), getState().settings.weekStartsOn);
    el.addEventListener('click', handleClick);
    attachTimeGrid(el, {
      onOpen: (eventId, date) => openEventDetails(eventId, { date }),
      onCreate: ({ date, startMin }) => openEventForm({
        defaults: {
          category: 'university',
          repeat: 'weekly',
          date,
          day: weekdayKey(date),
          referenceDate: date,
          startTime: minutesToTime(startMin),
          moduleId: filters.moduleId,
          typeId: defaultTypeId(),
        },
      }),
      onMove: handleMove,
      refresh: render,
    });
    render();
    scrollToWorkingHours(el, { preferNow: false });
    // Keep the whole day in view as the window resizes.
    resizeObserver = new ResizeObserver(() => {
      if (el) hourHeight = fitHourHeight(el, fitOptions()) ?? hourHeight;
    });
    resizeObserver.observe(el);
  },

  render,

  unmount() {
    resizeObserver?.disconnect();
    resizeObserver = null;
    el = null;
  },

  tick() {
    if (!el) return;
    if (renderedDay !== todayISO()) render();
    else updateNowLines(el);
  },

  onKey(event) {
    if (event.key === 'ArrowLeft') goToWeek(addDays(weekStart, -7));
    else if (event.key === 'ArrowRight') goToWeek(addDays(weekStart, 7));
    else if (event.key === 't' || event.key === 'T') goToWeek(todayISO());
    else return false;
    return true;
  },
};
