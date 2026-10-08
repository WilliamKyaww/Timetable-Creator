// Notes: a searchable list with an autosaving Markdown editor.

import { navigate } from '../core/router.js';
import { getState } from '../core/store.js';
import { formatDate, formatDateTimeStamp, toISODate, todayISO } from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html, raw } from '../lib/html.js';
import { renderMarkdown, toggleTaskLine } from '../lib/markdown.js';
import { debounce, normaliseSearchText, uid } from '../lib/utils.js';
import { moduleBadge } from '../components/task-card.js';
import { getModules, moduleLabel } from '../models/modules.js';
import {
  compareNotes, createNote, deleteNote, getNote, noteExcerpt, updateNote,
} from '../models/notes.js';
import { allProjects, allTags, tasksOnActiveBoards } from '../models/tasks.js';
import { mountTagInput, options } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { toast, undoToast } from '../ui/toast.js';

const SAVE_DELAY_MS = 450;

let el = null;
let selectedId = null;
let editorNoteId = null;
let knownUpdatedAt = null;
let mode = 'write';
let listQuery = '';
let listFilter = '';
let saveState = 'saved';

const saveDraft = debounce(() => {
  if (!el || !editorNoteId) return;
  const title = el.querySelector('[data-note-field="title"]')?.value ?? '';
  const content = el.querySelector('[data-note-field="content"]')?.value ?? '';
  const saved = updateNote(editorNoteId, { title, content });
  if (saved) knownUpdatedAt = saved.updatedAt;
  setSaveState('saved');
}, SAVE_DELAY_MS);

function setSaveState(state) {
  saveState = state;
  const indicator = el?.querySelector('[data-save-state]');
  if (indicator) {
    indicator.textContent = state === 'saving' ? 'Saving…' : 'Saved';
    indicator.dataset.saveState = state;
  }
}

function filteredNotes() {
  const terms = normaliseSearchText(listQuery).split(/\s+/).filter(Boolean);
  return getState().notes.filter((note) => {
    if (listFilter === 'pinned' && !note.pinned) return false;
    if (listFilter === 'unlinked' && (note.moduleId || note.taskId || note.eventId || note.project)) return false;
    if (listFilter.startsWith('module:') && note.moduleId !== listFilter.slice(7)) return false;
    if (listFilter.startsWith('project:') && note.project !== listFilter.slice(8)) return false;
    if (terms.length) {
      const text = normaliseSearchText(`${note.title} ${note.content} ${note.tags.join(' ')} ${note.project}`);
      if (!terms.every((term) => text.includes(term))) return false;
    }
    return true;
  }).sort(compareNotes);
}

/** "14:05" for notes edited today, otherwise "3 Oct". */
function relativeStamp(stamp) {
  const local = new Date(stamp);
  const iso = toISODate(local);
  if (iso === todayISO()) return local.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return formatDate(iso, { day: 'numeric', month: 'short' });
}

function renderList() {
  const notes = filteredNotes();
  const projects = allProjects();
  return html`
    <div class="notes-list__controls">
      <label class="task-filters__search notes-list__search">
        ${icon('search')}
        <span class="sr-only">Search notes</span>
        <input class="input input--sm" type="search" id="notes-query" data-list-query value="${listQuery}" placeholder="Search notes…" autocomplete="off">
      </label>
      <label class="sr-only" for="notes-filter">Filter notes</label>
      <select class="select select--sm" id="notes-filter" data-list-filter>
        <option value="">All notes</option>
        <option value="pinned" ${listFilter === 'pinned' ? 'selected' : ''}>Pinned</option>
        <option value="unlinked" ${listFilter === 'unlinked' ? 'selected' : ''}>General (unlinked)</option>
        ${getModules().length > 0 && html`<optgroup label="Modules">${options(getModules().map((m) => ({ id: `module:${m.id}`, label: moduleLabel(m) })), listFilter)}</optgroup>`}
        ${projects.length > 0 && html`<optgroup label="Projects">${options(projects.map((p) => ({ id: `project:${p}`, label: p })), listFilter)}</optgroup>`}
      </select>
    </div>
    ${notes.length
      ? html`<ul role="list" class="notes-list__items" data-scroll-key="notes-list">
          ${notes.map((note) => html`
            <li>
              <a class="note-item ${note.id === selectedId ? 'is-active' : ''}" href="#/notes/${note.id}" data-focus-key="note-${note.id}" ${note.id === selectedId ? html`aria-current="true"` : ''}>
                <span class="note-item__title">${note.pinned && icon('pin', { className: 'note-item__pin' })}${note.title}</span>
                <span class="note-item__excerpt">${noteExcerpt(note, 90) || 'No content'}</span>
                <span class="note-item__meta">
                  ${note.moduleId && moduleBadge(note.moduleId, { short: true })}
                  ${note.project && html`<span class="badge">${note.project}</span>`}
                  <span class="note-item__date">${relativeStamp(note.updatedAt)}</span>
                </span>
              </a>
            </li>`)}
        </ul>`
      : html`<div class="empty empty--compact">
          <div class="empty__icon">${icon('notes')}</div>
          <p class="empty__title">${getState().notes.length ? 'No matching notes' : 'No notes yet'}</p>
          <p class="empty__text">${getState().notes.length ? 'Try a different search or filter.' : 'Capture lecture notes, ideas and questions.'}</p>
          ${!getState().notes.length && html`<div class="empty__actions"><button type="button" class="btn btn--primary btn--sm" data-action="new-note">${icon('plus')}New note</button></div>`}
        </div>`}`;
}

function linkOptions(note) {
  const { tasks, events } = getState();
  // Tasks on archived boards are left out, unless this note is already linked to one.
  const active = tasksOnActiveBoards();
  const linked = tasks.find((task) => task.id === note.taskId);
  const linkable = linked && !active.includes(linked) ? [...active, linked] : [...active];
  return {
    tasks: linkable.sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || a.title.localeCompare(b.title)),
    events: [...events].sort((a, b) => a.title.localeCompare(b.title)),
    selectedTask: note.taskId,
    selectedEvent: note.eventId,
  };
}

function renderEditor(note) {
  if (!note) {
    return html`
      <div class="empty notes-editor__empty">
        <div class="empty__icon">${icon('pencil')}</div>
        <p class="empty__title">Select a note</p>
        <p class="empty__text">Pick a note from the list, or start a new one. Notes support Markdown: **bold**, lists, - [ ] checklists and more.</p>
        <div class="empty__actions"><button type="button" class="btn btn--primary" data-action="new-note">${icon('plus')}New note</button></div>
      </div>`;
  }
  const links = linkOptions(note);
  const projectList = uid('note-projects');
  return html`
    <div class="notes-editor__toolbar">
      <button type="button" class="icon-btn icon-btn--sm notes-editor__back" data-action="back" aria-label="Back to notes list">${icon('arrow-left')}</button>
      <div class="segmented" role="group" aria-label="Editor mode">
        <button type="button" data-mode="write" aria-pressed="${String(mode === 'write')}">${icon('pencil')}Write</button>
        <button type="button" data-mode="preview" aria-pressed="${String(mode === 'preview')}">${icon('eye')}Preview</button>
      </div>
      <span class="notes-editor__save" data-save-state="${saveState}" aria-live="polite">${saveState === 'saving' ? 'Saving…' : 'Saved'}</span>
      <span class="toolbar__spacer"></span>
      <button type="button" class="icon-btn icon-btn--sm" data-action="pin" aria-pressed="${String(note.pinned)}" aria-label="${note.pinned ? 'Unpin note' : 'Pin note'}" title="${note.pinned ? 'Unpin' : 'Pin to top'}">${icon('pin')}</button>
      <button type="button" class="icon-btn icon-btn--sm" data-action="delete" aria-label="Delete note" title="Delete note">${icon('trash')}</button>
    </div>

    <label class="sr-only" for="note-title">Note title</label>
    <input class="input input--bare notes-editor__title" id="note-title" data-note-field="title" value="${note.title}" placeholder="Untitled note" autocomplete="off">

    <div class="notes-editor__props">
      <div class="notes-prop">
        <label class="notes-prop__label" for="note-module">${icon('modules')}Module</label>
        <select class="select select--sm" id="note-module" data-note-prop="moduleId">
          <option value="">None</option>
          ${options(getModules().map((m) => ({ id: m.id, label: moduleLabel(m) })), note.moduleId)}
        </select>
      </div>
      <div class="notes-prop">
        <label class="notes-prop__label" for="note-task">${icon('check-circle')}Task</label>
        <select class="select select--sm" id="note-task" data-note-prop="taskId">
          <option value="">None</option>
          ${options(links.tasks.map((t) => ({ id: t.id, label: t.title })), links.selectedTask)}
        </select>
      </div>
      <div class="notes-prop">
        <label class="notes-prop__label" for="note-event">${icon('calendar')}Event</label>
        <select class="select select--sm" id="note-event" data-note-prop="eventId">
          <option value="">None</option>
          ${options(links.events.map((e) => ({ id: e.id, label: e.title })), links.selectedEvent)}
        </select>
      </div>
      <div class="notes-prop">
        <label class="notes-prop__label" for="note-project">${icon('briefcase')}Project</label>
        <input class="input input--sm" id="note-project" data-note-prop="project" value="${note.project}" list="${projectList}" placeholder="None" autocomplete="off">
        <datalist id="${projectList}">${allProjects().map((p) => html`<option value="${p}">`)}</datalist>
      </div>
      <div class="notes-prop notes-prop--tags">
        <span class="notes-prop__label">${icon('tag')}Tags</span>
        <div data-note-tags></div>
      </div>
    </div>

    <div class="notes-editor__content">
      ${mode === 'write'
        ? html`
          <label class="sr-only" for="note-content">Note content</label>
          <textarea class="notes-editor__textarea" id="note-content" data-note-field="content" placeholder="Start writing… Markdown is supported: # Heading, **bold**, - lists, - [ ] checklists">${note.content}</textarea>`
        : html`<div class="prose notes-editor__preview" data-preview>${note.content.trim() ? raw(renderMarkdown(note.content)) : html`<p class="muted-text">Nothing to preview yet.</p>`}</div>`}
    </div>

    <p class="notes-editor__meta">Created ${formatDateTimeStamp(note.createdAt)} · Last edited ${formatDateTimeStamp(note.updatedAt)}</p>`;
}

function mountEditor(note) {
  const pane = el.querySelector('[data-editor]');
  if (!pane) return;
  pane.innerHTML = renderEditor(note).toString();
  editorNoteId = note?.id || null;
  knownUpdatedAt = note?.updatedAt || null;
  if (note) {
    mountTagInput(pane.querySelector('[data-note-tags]'), {
      tags: note.tags,
      suggestions: allTags(),
      onChange: (tags) => {
        const saved = updateNote(note.id, { tags });
        if (saved) knownUpdatedAt = saved.updatedAt;
      },
    });
  }
}

function render() {
  if (!el) return;
  if (listFilter.startsWith('module:') && !getState().modules.some((module) => `module:${module.id}` === listFilter)) listFilter = '';
  const note = selectedId ? getNote(selectedId) : null;
  if (selectedId && !note) {
    selectedId = null;
    navigate('notes');
    return;
  }
  el.classList.toggle('has-selection', Boolean(note));

  renderPreservingFocus(el.querySelector('[data-list]'), renderList().toString());

  // Only rebuild the editor when switching notes or when the note changed
  // somewhere else (another tab, import) — never while the user is typing.
  const externallyChanged = note && note.updatedAt !== knownUpdatedAt && editorNoteId === note.id;
  if (editorNoteId !== (note?.id || null) || externallyChanged) mountEditor(note);
  else if (note) el.querySelector('.notes-editor__meta').textContent = `Created ${formatDateTimeStamp(note.createdAt)} · Last edited ${formatDateTimeStamp(note.updatedAt)}`;
}

function newNote() {
  saveDraft.flush();
  const defaults = {};
  if (listFilter.startsWith('module:')) defaults.moduleId = listFilter.slice(7);
  if (listFilter.startsWith('project:')) defaults.project = listFilter.slice(8);
  const note = createNote({ ...defaults, title: 'Untitled note' });
  mode = 'write';
  navigate(`notes/${note.id}`);
  requestAnimationFrame(() => {
    const title = el?.querySelector('#note-title');
    title?.focus();
    title?.select();
  });
}

async function removeNote() {
  const note = getNote(editorNoteId);
  if (!note) return;
  const confirmed = await confirmDialog({
    title: 'Delete note?',
    message: `“${note.title}” will be permanently deleted.`,
    confirmLabel: 'Delete note',
  });
  if (!confirmed) return;
  saveDraft.cancel();
  const undo = deleteNote(note.id);
  navigate('notes');
  undoToast('Note deleted', undo);
}

function handleClick(event) {
  const modeButton = event.target.closest('[data-mode]');
  if (modeButton) {
    saveDraft.flush();
    mode = modeButton.dataset.mode;
    mountEditor(getNote(editorNoteId));
    return;
  }
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'new-note') newNote();
  else if (action === 'delete') removeNote();
  else if (action === 'back') {
    saveDraft.flush();
    navigate('notes');
  } else if (action === 'pin') {
    const note = getNote(editorNoteId);
    const saved = updateNote(note.id, { pinned: !note.pinned });
    knownUpdatedAt = saved.updatedAt;
    mountEditor(saved);
    toast(saved.pinned ? 'Note pinned' : 'Note unpinned', { type: 'info', duration: 2000 });
  }
}

function handleInput(event) {
  if (event.target.matches('[data-list-query]')) {
    listQuery = event.target.value;
    renderPreservingFocus(el.querySelector('[data-list]'), renderList().toString());
  } else if (event.target.matches('[data-note-field]')) {
    setSaveState('saving');
    saveDraft();
  }
}

function handleChange(event) {
  if (event.target.matches('[data-list-filter]')) {
    listFilter = event.target.value;
    render();
    return;
  }
  const prop = event.target.dataset.noteProp;
  if (prop && editorNoteId) {
    const saved = updateNote(editorNoteId, { [prop]: event.target.value.trim() || null });
    if (saved) knownUpdatedAt = saved.updatedAt;
    return;
  }
  const line = event.target.dataset.taskLine;
  if (line !== undefined && editorNoteId) {
    const note = getNote(editorNoteId);
    const saved = updateNote(note.id, { content: toggleTaskLine(note.content, Number(line)) });
    if (saved) {
      knownUpdatedAt = saved.updatedAt;
      mountEditor(saved);
    }
  }
}

function handleKeydown(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    saveDraft.flush();
    toast('Note saved', { type: 'info', duration: 1600 });
  }
}

export default {
  title: () => (selectedId && getNote(selectedId) ? `${getNote(selectedId).title} · Notes` : 'Notes'),

  mount(container, params) {
    el = document.createElement('div');
    el.className = 'view view--fill notes-view';
    el.innerHTML = html`
      <header class="view-header">
        <div>
          <h1 class="view-header__title" tabindex="-1">Notes</h1>
          <p class="view-header__subtitle">Lecture notes, ideas and questions — linked to your modules and tasks.</p>
        </div>
        <div class="view-header__actions">
          <button type="button" class="btn btn--primary" data-action="new-note">${icon('plus')}New note</button>
        </div>
      </header>
      <div class="notes-layout">
        <aside class="notes-list card" data-list aria-label="Notes list"></aside>
        <section class="notes-editor card" data-editor aria-label="Note editor"></section>
      </div>`.toString();
    container.append(el);
    el.addEventListener('click', handleClick);
    el.addEventListener('input', handleInput);
    el.addEventListener('change', handleChange);
    el.addEventListener('keydown', handleKeydown);
    el.addEventListener('focusout', (event) => event.target.matches('[data-note-field]') && saveDraft.flush());
    selectedId = params[0] || null;
    editorNoteId = undefined;
    render();
  },

  update(params) {
    const next = params[0] || null;
    if (next !== selectedId) saveDraft.flush();
    selectedId = next;
    render();
  },

  render,

  unmount() {
    saveDraft.flush();
    el = null;
    editorNoteId = null;
  },
};
