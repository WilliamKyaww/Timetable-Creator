// Central application state.
//
// The persisted document holds every profile's workspace (see schema.js).
// Most of the app only cares about the active profile, so `getState()`
// returns a flattened view: the active workspace's collections (events,
// tasks, modules…) alongside `settings`, `profiles` and `activeProfileId`.
// Edits to that view are written back into the active workspace.
//
// State is treated as immutable: every change produces a new top-level object
// and new arrays for the collections that changed. Views subscribe to changes
// and re-render; persistence happens automatically after each change.
//
// Because every change replaces the document, undo/redo is simply a matter of
// keeping the documents from before and after each change (unchanged parts are
// shared, so this is cheap).

import {
  WORKSPACE_KEYS, createDefaultState, normaliseState, normaliseWorkspace,
} from './schema.js';
import * as storage from './storage.js';

let data = createDefaultState();
let state = flatten(data);
const listeners = new Set();
const saveErrorListeners = new Set();
let savePending = false;

// Undo/redo history ---------------------------------------------------------

const HISTORY_LIMIT = 100;
// Autosaving edits (typing a note, a planner day note) arrive every half a
// second or so; bursts to the same record become one undo step.
const COALESCE_MS = 2500;
const COALESCING_COLLECTIONS = new Set(['notes', 'planner']);
const undoStack = [];
const redoStack = [];
const historyListeners = new Set();
let coalesceBlocked = false;

const NOUNS = {
  events: 'event', tasks: 'task', boards: 'board', modules: 'module', notes: 'note', eventTypes: 'event type',
  terms: 'term', planner: 'planner', settings: 'settings', profiles: 'profile',
};
const VERBS = { insert: 'Added', update: 'Edited', remove: 'Deleted' };

function findRecord(document, meta) {
  if (!document || !meta.id) return null;
  const list = meta.collection === 'profiles'
    ? document.profiles
    : document.workspaces[document.activeProfileId]?.[meta.collection];
  return Array.isArray(list) ? list.find((item) => item.id === meta.id) : null;
}

/** A short description of a change, e.g. 'Deleted task “Finish coursework”'. */
function describeChange(meta, before, after) {
  if (meta.label) return meta.label;
  if (meta.collection === 'settings') return 'Changed settings';
  if (meta.collection === 'planner') return 'Edited planner';
  const noun = NOUNS[meta.collection];
  const verb = VERBS[meta.type];
  if (!noun || !verb) return 'Change';
  const record = findRecord(after, meta) || findRecord(before, meta);
  const name = record?.title || record?.name;
  return name ? `${verb} ${noun} “${name}”` : `${verb} ${noun}`;
}

function notifyHistory() {
  historyListeners.forEach((listener) => listener(historyState()));
}

function recordHistory(before, after, meta) {
  if (meta.history === false || before === after) return;
  const now = Date.now();
  const key = COALESCING_COLLECTIONS.has(meta.collection) && meta.type === 'update' ? `${meta.collection}:${meta.id || ''}` : null;
  const last = undoStack[undoStack.length - 1];
  if (key && !coalesceBlocked && last?.key === key && now - last.time < COALESCE_MS) {
    last.after = after;
    last.time = now;
  } else {
    undoStack.push({ before, after, label: describeChange(meta, before, after), key, time: now });
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift();
  }
  coalesceBlocked = false;
  redoStack.length = 0;
  notifyHistory();
}

function clearHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  notifyHistory();
}

export function historyState() {
  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undoLabel: undoStack[undoStack.length - 1]?.label || '',
    redoLabel: redoStack[redoStack.length - 1]?.label || '',
  };
}

export function onHistoryChange(listener) {
  historyListeners.add(listener);
}

function applySnapshot(document) {
  data = document;
  state = flatten(data);
  coalesceBlocked = true;
  scheduleSave();
  listeners.forEach((listener) => listener(state, { type: 'history' }));
  notifyHistory();
}

/** Reverts the most recent change. Returns its description, or null if there is nothing to undo. */
export function undo() {
  const entry = undoStack.pop();
  if (!entry) return null;
  redoStack.push(entry);
  applySnapshot(entry.before);
  return entry.label;
}

/** Re-applies the most recently undone change. Returns its description, or null. */
export function redo() {
  const entry = redoStack.pop();
  if (!entry) return null;
  undoStack.push(entry);
  applySnapshot(entry.after);
  return entry.label;
}

function flatten(document) {
  return {
    ...document.workspaces[document.activeProfileId],
    settings: document.settings,
    profiles: document.profiles,
    activeProfileId: document.activeProfileId,
  };
}

/** The active profile's data plus shared settings and the profile list. */
export function getState() {
  return state;
}

/** The complete stored document, including inactive profiles (for export). */
export function getData() {
  return data;
}

export function initStore() {
  const { data: stored, corrupted } = storage.loadData();
  data = stored ? normaliseState(stored).state : createDefaultState();
  state = flatten(data);
  // Save data written by an older version in the current format straight away.
  if (stored && stored.version !== data.version) storage.saveData(data);
  storage.onExternalChange(reloadFromStorage);
  window.addEventListener('pagehide', flushSave);
  return { firstRun: !stored, corrupted, persistent: storage.isPersistent };
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function onSaveError(listener) {
  saveErrorListeners.add(listener);
}

function flushSave() {
  if (!savePending) return;
  savePending = false;
  const result = storage.saveData(data);
  if (!result.ok) saveErrorListeners.forEach((listener) => listener(result.error));
}

function scheduleSave() {
  if (savePending) return;
  savePending = true;
  // Coalesce several synchronous changes into one write.
  queueMicrotask(flushSave);
}

function commitData(nextData, meta = {}) {
  const before = data;
  data = nextData;
  state = flatten(data);
  scheduleSave();
  recordHistory(before, nextData, meta);
  listeners.forEach((listener) => listener(state, meta));
}

/** Writes an edited flattened view back into the stored document. */
function commit(nextState, meta = {}) {
  const workspace = Object.fromEntries(WORKSPACE_KEYS.map((key) => [key, nextState[key]]));
  commitData({
    ...data,
    settings: nextState.settings,
    profiles: nextState.profiles,
    workspaces: { ...data.workspaces, [data.activeProfileId]: workspace },
  }, meta);
}

function reloadFromStorage() {
  const { data: stored } = storage.loadData();
  data = stored ? normaliseState(stored).state : createDefaultState();
  state = flatten(data);
  // Another tab changed the data, so older snapshots would overwrite its work.
  clearHistory();
  listeners.forEach((listener) => listener(state, { source: 'external' }));
}

export function insertItem(collection, item) {
  commit({ ...state, [collection]: [...state[collection], item] }, { collection, type: 'insert', id: item.id });
  return item;
}

/** Applies `updater(item) => newItem` to one item. Returns the updated item or null. */
export function updateItem(collection, id, updater) {
  let updated = null;
  const items = state[collection].map((item) => {
    if (item.id !== id) return item;
    updated = updater(item);
    return updated;
  });
  if (!updated) return null;
  commit({ ...state, [collection]: items }, { collection, type: 'update', id });
  return updated;
}

export function removeItem(collection, id) {
  const item = state[collection].find((entry) => entry.id === id);
  if (!item) return null;
  commit({ ...state, [collection]: state[collection].filter((entry) => entry.id !== id) }, { collection, type: 'remove', id });
  return item;
}

/** Low-level escape hatch for changes spanning several collections of the active profile. */
export function setState(producer, meta = {}) {
  commit({ ...state, ...producer(state) }, meta);
}

/** Changes the stored document directly (profiles: create, switch, delete). */
export function updateData(producer, meta = {}) {
  commitData(normaliseState(producer(data)).state, meta);
}

/** Replaces everything, e.g. after importing a backup. */
export function replaceState(nextData, meta = {}) {
  commitData(normaliseState(nextData).state, { type: 'replace', label: 'Replaced all data', ...meta });
}

/** Replaces only the active profile's data, e.g. with sample data. */
export function replaceWorkspace(workspace, meta = {}) {
  commitData({
    ...data,
    workspaces: { ...data.workspaces, [data.activeProfileId]: normaliseWorkspace(workspace).workspace },
  }, { type: 'replace', label: 'Replaced profile data', ...meta });
}
