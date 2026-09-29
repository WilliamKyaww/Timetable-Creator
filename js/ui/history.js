// Undo / redo controls: Ctrl+Z, Ctrl+Y (or Ctrl+Shift+Z) and the top-bar
// buttons. The history itself lives in the store, so every change made
// anywhere in the app — adding, editing, moving, completing, deleting,
// importing — can be undone.

import { historyState, onHistoryChange, redo, undo } from '../core/store.js';
import { isTypingTarget } from '../lib/dom.js';
import { icon } from './icons.js';
import { toast } from './toast.js';

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = IS_MAC ? '⌘' : 'Ctrl';

export function performUndo() {
  const label = undo();
  if (!label) {
    toast('Nothing to undo', { type: 'info', duration: 1600 });
    return;
  }
  toast(`Undone: ${label}`, { type: 'info', action: { label: 'Redo', onClick: performRedo } });
}

export function performRedo() {
  const label = redo();
  if (!label) {
    toast('Nothing to redo', { type: 'info', duration: 1600 });
    return;
  }
  toast(`Redone: ${label}`, { type: 'info', action: { label: 'Undo', onClick: performUndo } });
}

/**
 * Whether Ctrl+Z / Ctrl+Y should act on the app's history. Inside text fields
 * the browser's own text undo applies, and while a dialog is open the form in
 * it is the thing being edited.
 */
function historyShortcutAllowed(event) {
  if (isTypingTarget(event.target)) return false;
  if (document.querySelector('dialog[open]:not(.is-closing), .is-sorting, .is-dragging-event')) return false;
  return true;
}

/** Handles the undo/redo keys. Returns true when the event was consumed. */
export function handleHistoryKeys(event) {
  const mod = event.ctrlKey || event.metaKey;
  if (!mod || event.altKey) return false;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return false;
  if (!historyShortcutAllowed(event)) return false;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) performRedo();
  else performUndo();
  return true;
}

function updateButtons({ canUndo, canRedo, undoLabel, redoLabel }) {
  const undoButton = document.querySelector('[data-action="undo"]');
  const redoButton = document.querySelector('[data-action="redo"]');
  if (!undoButton || !redoButton) return;
  undoButton.disabled = !canUndo;
  redoButton.disabled = !canRedo;
  undoButton.title = canUndo ? `Undo: ${undoLabel} (${MOD}+Z)` : `Nothing to undo (${MOD}+Z)`;
  redoButton.title = canRedo ? `Redo: ${redoLabel} (${MOD}+Y)` : `Nothing to redo (${MOD}+Y)`;
  undoButton.setAttribute('aria-label', canUndo ? `Undo: ${undoLabel}` : 'Undo');
  redoButton.setAttribute('aria-label', canRedo ? `Redo: ${redoLabel}` : 'Redo');
}

export function initHistoryControls() {
  const undoButton = document.querySelector('[data-action="undo"]');
  const redoButton = document.querySelector('[data-action="redo"]');
  undoButton.innerHTML = icon('undo').toString();
  redoButton.innerHTML = icon('redo').toString();
  undoButton.addEventListener('click', performUndo);
  redoButton.addEventListener('click', performRedo);
  onHistoryChange(updateButtons);
  updateButtons(historyState());
}
