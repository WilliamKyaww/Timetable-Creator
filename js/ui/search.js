// Global search: an ARIA combobox in the top bar that searches modules,
// events, tasks and notes in one go.

import { fmtTimeRange } from '../core/format.js';
import { navigate } from '../core/router.js';
import { getState } from '../core/store.js';
import { formatDate } from '../lib/dates.js';
import { html, raw, escapeHtml } from '../lib/html.js';
import { debounce, normaliseSearchText } from '../lib/utils.js';
import { openEventDetails } from '../components/event-details.js';
import { openTaskForm } from '../forms/task-form.js';
import { describeSchedule, getEventType, isClass } from '../models/events.js';
import { getModule } from '../models/modules.js';
import { noteExcerpt } from '../models/notes.js';
import { columnName } from '../models/boards.js';
import { tasksOnActiveBoards } from '../models/tasks.js';
import { icon } from './icons.js';

const RESULTS_PER_GROUP = 6;
let input = null;
let listbox = null;
let results = [];
let activeIndex = -1;

function score(title, query, text, terms) {
  if (!terms.every((term) => text.includes(term))) return 0;
  const normalisedTitle = normaliseSearchText(title);
  if (normalisedTitle.startsWith(query)) return 3;
  if (terms.every((term) => normalisedTitle.includes(term))) return 2;
  return 1;
}

function collect(items, query, terms, toResult) {
  return items
    .map((item) => {
      const result = toResult(item);
      return { ...result, score: score(result.title, query, normaliseSearchText(result.haystack), terms) };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, RESULTS_PER_GROUP);
}

export function search(rawQuery) {
  const query = normaliseSearchText(rawQuery).trim();
  const terms = query.split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const state = getState();
  const moduleName = (id) => getModule(id)?.name || '';

  const groups = [
    {
      label: 'Modules',
      items: collect(state.modules, query, terms, (module) => ({
        kind: 'module',
        id: module.id,
        icon: 'modules',
        colour: module.colour,
        title: module.name,
        meta: [module.code, module.lecturer].filter(Boolean).join(' · ') || 'Module',
        haystack: [module.name, module.code, module.lecturer, module.description].join(' '),
      })),
    },
    {
      label: 'Classes & events',
      items: collect(state.events, query, terms, (event) => ({
        kind: 'event',
        id: event.id,
        icon: isClass(event, state) ? 'timetable' : 'calendar',
        title: event.title,
        meta: `${describeSchedule(event)} · ${fmtTimeRange(event.startTime, event.endTime)}${event.location ? ` · ${event.location}` : ''}`,
        haystack: [event.title, event.location, event.lecturer, event.notes, moduleName(event.moduleId), getEventType(event.typeId)?.name].join(' '),
      })),
    },
    {
      label: 'Tasks',
      items: collect(tasksOnActiveBoards(state), query, terms, (task) => ({
        kind: 'task',
        id: task.id,
        icon: task.kind === 'assignment' ? 'flag' : 'check-circle',
        title: task.title,
        meta: [
          columnName(task.boardId, task.status),
          task.dueDate && `Due ${formatDate(task.dueDate, { day: 'numeric', month: 'short' })}`,
          moduleName(task.moduleId),
        ].filter(Boolean).join(' · '),
        haystack: [
          task.title, task.description, task.notes, task.project, moduleName(task.moduleId),
          task.tags.join(' '), task.subtasks.map((sub) => sub.title).join(' '),
        ].join(' '),
      })),
    },
    {
      label: 'Notes',
      items: collect(state.notes, query, terms, (note) => ({
        kind: 'note',
        id: note.id,
        icon: 'notes',
        title: note.title,
        meta: noteExcerpt(note, 70) || 'Empty note',
        haystack: [note.title, note.content, note.tags.join(' '), note.project, moduleName(note.moduleId)].join(' '),
      })),
    },
  ];
  return groups.filter((group) => group.items.length);
}

/** Wraps occurrences of the search terms in <mark>, escaping everything else. */
function highlight(text, terms) {
  const lower = text.toLowerCase();
  const ranges = [];
  for (const term of terms) {
    let from = 0;
    let index;
    while (term && (index = lower.indexOf(term, from)) !== -1) {
      ranges.push([index, index + term.length]);
      from = index + term.length;
    }
  }
  if (!ranges.length) return escapeHtml(text);
  ranges.sort((a, b) => a[0] - b[0]);
  let out = '';
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start < cursor) continue;
    out += `${escapeHtml(text.slice(cursor, start))}<mark>${escapeHtml(text.slice(start, end))}</mark>`;
    cursor = end;
  }
  return out + escapeHtml(text.slice(cursor));
}

function openResult(result) {
  closeResults();
  input.value = '';
  input.blur();
  document.querySelector('.topbar')?.classList.remove('is-searching');
  if (result.kind === 'module') navigate(`modules/${result.id}`);
  else if (result.kind === 'note') navigate(`notes/${result.id}`);
  else if (result.kind === 'event') openEventDetails(result.id);
  else if (result.kind === 'task') {
    const task = getState().tasks.find((item) => item.id === result.id);
    if (task) openTaskForm({ task });
  }
}

function setActive(index) {
  activeIndex = index;
  listbox.querySelectorAll('[role="option"]').forEach((option, i) => {
    option.setAttribute('aria-selected', String(i === index));
    if (i === index) option.scrollIntoView({ block: 'nearest' });
  });
  input.setAttribute('aria-activedescendant', index >= 0 ? `search-option-${index}` : '');
}

function closeResults() {
  listbox.hidden = true;
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
  activeIndex = -1;
}

function renderResults() {
  const query = input.value.trim();
  if (!query) {
    closeResults();
    return;
  }
  const groups = search(query);
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  results = groups.flatMap((group) => group.items);
  let index = -1;

  listbox.innerHTML = groups.length
    ? html`${groups.map((group) => html`
        <div role="group" aria-label="${group.label}">
          <div class="search__group-label" aria-hidden="true">${group.label}</div>
          ${group.items.map((item) => {
            index += 1;
            return html`
              <div class="search__option" role="option" id="search-option-${index}" data-index="${index}" aria-selected="false">
                ${item.colour ? html`<span class="dot dot--lg dot--square" style="--dot: ${item.colour}"></span>` : icon(item.icon)}
                <span class="search__option-text">
                  <span class="search__option-title">${raw(highlight(item.title, terms))}</span>
                  <span class="search__option-meta">${item.meta}</span>
                </span>
              </div>`;
          })}
        </div>`)}
      <div class="search__footer" aria-hidden="true">
        <span><kbd class="kbd">↑</kbd><kbd class="kbd">↓</kbd> navigate</span>
        <span><kbd class="kbd">Enter</kbd> open</span>
        <span><kbd class="kbd">Esc</kbd> close</span>
      </div>`
    : html`<div class="search__empty">No results for “${query}”</div>`;

  listbox.hidden = false;
  input.setAttribute('aria-expanded', 'true');
  setActive(results.length ? 0 : -1);
}

export function focusSearch() {
  if (!input) return;
  document.querySelector('.topbar')?.classList.add('is-searching');
  input.focus();
  input.select();
}

export function initSearch(container) {
  container.innerHTML = html`
    <div class="search" role="search">
      <label class="search__field">
        ${icon('search')}
        <input class="search__input" type="search" placeholder="Search classes, tasks, notes…" aria-label="Search everything"
          role="combobox" aria-expanded="false" aria-controls="search-results" aria-autocomplete="list" autocomplete="off" spellcheck="false">
        <span class="search__shortcut" aria-hidden="true"><kbd class="kbd">Ctrl</kbd><kbd class="kbd">K</kbd></span>
      </label>
      <div class="search__results" id="search-results" role="listbox" aria-label="Search results" hidden></div>
    </div>`.toString();

  input = container.querySelector('.search__input');
  listbox = container.querySelector('.search__results');

  input.addEventListener('input', debounce(renderResults, 80));
  input.addEventListener('focus', () => input.value.trim() && renderResults());
  input.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (listbox.hidden) renderResults();
      if (!results.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((activeIndex + step + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (activeIndex >= 0 && results[activeIndex]) openResult(results[activeIndex]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (!listbox.hidden) closeResults();
      else {
        input.value = '';
        input.blur();
        document.querySelector('.topbar')?.classList.remove('is-searching');
      }
    }
  });

  listbox.addEventListener('pointerdown', (event) => event.preventDefault()); // keep input focus
  listbox.addEventListener('click', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option) openResult(results[Number(option.dataset.index)]);
  });
  listbox.addEventListener('pointermove', (event) => {
    const option = event.target.closest('[role="option"]');
    if (option && Number(option.dataset.index) !== activeIndex) setActive(Number(option.dataset.index));
  });

  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement !== input) {
        closeResults();
        if (!input.value) document.querySelector('.topbar')?.classList.remove('is-searching');
      }
    }, 120);
  });
}
