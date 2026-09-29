import { normaliseNote } from '../core/schema.js';
import { getState, insertItem, removeItem, updateItem } from '../core/store.js';

export function getNote(id) {
  return getState().notes.find((note) => note.id === id) || null;
}

export function compareNotes(a, b) {
  return Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt);
}

export function createNote(input = {}) {
  const note = normaliseNote({ ...input, id: undefined, createdAt: undefined, updatedAt: undefined });
  return insertItem('notes', note);
}

export function updateNote(id, changes) {
  return updateItem('notes', id, (note) => normaliseNote({
    ...note,
    ...changes,
    id,
    createdAt: note.createdAt,
    updatedAt: new Date().toISOString(),
  }) || note);
}

/** Deletes a note. Returns an undo function. */
export function deleteNote(id) {
  const note = removeItem('notes', id);
  return () => note && insertItem('notes', note);
}

/** Notes linked to any of the given entities. */
export function notesLinkedTo({ moduleId, taskId, eventId }) {
  return getState().notes
    .filter((note) => (moduleId && note.moduleId === moduleId)
      || (taskId && note.taskId === taskId)
      || (eventId && note.eventId === eventId))
    .sort(compareNotes);
}

/** First meaningful line of a note's content, stripped of Markdown syntax. */
export function noteExcerpt(note, length = 120) {
  const text = note.content
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#+\s*/gm, '')
    .replace(/^\s*[-*+]\s+(\[[ xX]\]\s*)?/gm, '')
    .replace(/[*_`>#[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
}
