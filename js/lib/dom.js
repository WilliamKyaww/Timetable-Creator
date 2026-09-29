export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

/**
 * Delegated event listener: `handler(event, matchedElement)` runs when an
 * event of `type` originates inside an element matching `selector`.
 * Returns a function that removes the listener.
 */
export function on(root, type, selector, handler, options) {
  const listener = (event) => {
    const target = event.target instanceof Element ? event.target.closest(selector) : null;
    if (target && root.contains(target)) handler(event, target);
  };
  root.addEventListener(type, listener, options);
  return () => root.removeEventListener(type, listener, options);
}

/** True when the keyboard event originates from a text-entry element. */
export function isTypingTarget(target) {
  if (!(target instanceof Element)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  return !['checkbox', 'radio', 'button', 'submit', 'range', 'color'].includes(target.type);
}

export function focusFirst(root) {
  const focusable = root.querySelector('[autofocus], input:not([type="hidden"]):not([disabled]), select, textarea, button:not([disabled])');
  focusable?.focus();
}

/**
 * Re-renders `root.innerHTML` while keeping keyboard focus, caret position and
 * scroll offsets intact. Elements are matched by id or `data-focus-key`.
 */
export function renderPreservingFocus(root, markup) {
  const active = document.activeElement;
  const key = active && root.contains(active) ? (active.id || active.dataset.focusKey) : null;
  const selection = key && 'selectionStart' in active
    ? { start: active.selectionStart, end: active.selectionEnd, value: active.value }
    : null;
  const scrollers = $$('[data-scroll-key]', root).map((el) => [el.dataset.scrollKey, el.scrollTop, el.scrollLeft]);

  root.innerHTML = markup;

  for (const [scrollKey, top, left] of scrollers) {
    const el = root.querySelector(`[data-scroll-key="${scrollKey}"]`);
    if (el) {
      el.scrollTop = top;
      el.scrollLeft = left;
    }
  }
  if (!key) return;
  const next = root.querySelector(`#${CSS.escape(key)}`) || root.querySelector(`[data-focus-key="${CSS.escape(key)}"]`);
  if (!next) return;
  if (selection && next.value !== selection.value && typeof selection.value === 'string') {
    next.value = selection.value;
  }
  next.focus({ preventScroll: true });
  if (selection && 'setSelectionRange' in next) {
    try {
      next.setSelectionRange(selection.start, selection.end);
    } catch {
      // Some input types (date, time) do not support selection ranges.
    }
  }
}
