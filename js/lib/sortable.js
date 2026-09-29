// Pointer-based drag and drop between lists (Kanban columns, planner days).
//
// Uses pointer events rather than the HTML5 drag-and-drop API so that it works
// with buttons inside cards, on touch screens (long-press to pick up), and
// gives full control over the placeholder and ghost.

const DRAG_THRESHOLD_PX = 5;
const TOUCH_HOLD_MS = 280;
const TOUCH_TOLERANCE_PX = 8;
const EDGE_PX = 56;
const SCROLL_STEP_PX = 14;
const NO_DRAG = 'input, select, textarea, a, [data-no-drag]';
const CLICK_SUPPRESS_MS = 120;

function scrollableAncestors(el) {
  const list = [];
  for (let node = el; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY + style.overflowX)) list.push(node);
  }
  return list;
}

function autoScroll(zone, x, y) {
  for (const node of scrollableAncestors(zone)) {
    const rect = node.getBoundingClientRect();
    if (y < rect.top + EDGE_PX) node.scrollTop -= SCROLL_STEP_PX;
    else if (y > rect.bottom - EDGE_PX) node.scrollTop += SCROLL_STEP_PX;
    if (x < rect.left + EDGE_PX) node.scrollLeft -= SCROLL_STEP_PX;
    else if (x > rect.right - EDGE_PX) node.scrollLeft += SCROLL_STEP_PX;
  }
}

/**
 * @param {HTMLElement} root Stable container that survives re-renders.
 * @param {object} options
 * @param {string} options.item Selector for draggable items (must have data-drag-id).
 * @param {string} options.zone Selector for drop zones.
 * @param {(drop: {id: string, zone: HTMLElement, beforeId: ?string, afterId: ?string}) => void} options.onDrop
 */
export function createSortable(root, { item: itemSelector, zone: zoneSelector, onDrop }) {
  let pending = null;
  let drag = null;
  let suppressClickUntil = 0;
  const controller = new AbortController();
  const { signal } = controller;

  const placeholder = document.createElement('div');
  placeholder.className = 'drop-placeholder';

  const cleanUp = () => {
    if (!drag) return;
    drag.ghost.remove();
    drag.source.classList.remove('is-drag-source');
    placeholder.remove();
    document.querySelectorAll('.is-drop-target').forEach((el) => el.classList.remove('is-drop-target'));
    document.body.classList.remove('is-sorting');
    drag = null;
  };

  const begin = (state, x, y) => {
    const rect = state.source.getBoundingClientRect();
    const ghost = state.source.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.removeAttribute('id');
    ghost.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    ghost.style.width = `${rect.width}px`;
    ghost.style.height = `${rect.height}px`;
    document.body.append(ghost);
    placeholder.style.height = `${rect.height}px`;
    // The placeholder takes the dragged item's place (the item itself is hidden),
    // so nothing below it jumps when the drag starts.
    state.source.parentElement.insertBefore(placeholder, state.source);
    state.source.classList.add('is-drag-source');
    document.body.classList.add('is-sorting');
    drag = { ...state, ghost, offsetX: x - rect.left, offsetY: y - rect.top, zone: null };
    navigator.vibrate?.(10);
    move(x, y);
  };

  const move = (x, y) => {
    drag.ghost.style.transform = `translate(${x - drag.offsetX}px, ${y - drag.offsetY}px) rotate(1.5deg)`;
    const under = document.elementFromPoint(x, y);
    const zone = under?.closest(zoneSelector);
    if (zone !== drag.zone) {
      drag.zone?.classList.remove('is-drop-target');
      zone?.classList.add('is-drop-target');
      drag.zone = zone || null;
    }
    if (!zone) {
      placeholder.remove();
      autoScroll(root, x, y);
      return;
    }
    const siblings = [...zone.querySelectorAll(itemSelector)].filter((el) => el !== drag.source && el.closest(zoneSelector) === zone);
    const before = siblings.find((el) => {
      const rect = el.getBoundingClientRect();
      return y < rect.top + rect.height / 2;
    });
    if (before) zone.insertBefore(placeholder, before);
    else zone.append(placeholder);
    autoScroll(zone, x, y);
  };

  const finish = () => {
    const { zone, source } = drag;
    let result = null;
    if (zone && placeholder.parentElement === zone) {
      // Neighbouring items, skipping the (hidden) dragged item itself.
      const neighbour = (step) => {
        let el = placeholder[step];
        while (el && (el === source || !el.matches(itemSelector))) el = el[step];
        return el;
      };
      const prev = neighbour('previousElementSibling');
      const next = neighbour('nextElementSibling');
      result = {
        id: source.dataset.dragId,
        zone,
        beforeId: prev ? prev.dataset.dragId : null,
        afterId: next ? next.dataset.dragId : null,
      };
    }
    cleanUp();
    suppressClickUntil = performance.now() + CLICK_SUPPRESS_MS;
    if (result) onDrop(result);
  };

  const cancel = () => {
    clearTimeout(pending?.timer);
    pending = null;
    if (drag) {
      cleanUp();
      suppressClickUntil = performance.now() + CLICK_SUPPRESS_MS;
    }
  };

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    const source = event.target.closest(itemSelector);
    if (!source || !root.contains(source) || event.target.closest(NO_DRAG)) return;
    pending = { source, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, touch: event.pointerType === 'touch' };
    if (pending.touch) {
      pending.timer = setTimeout(() => {
        if (pending) {
          const state = pending;
          pending = null;
          begin(state, state.startX, state.startY);
        }
      }, TOUCH_HOLD_MS);
    }
  }, { signal });

  window.addEventListener('pointermove', (event) => {
    if (drag && event.pointerId === drag.pointerId) {
      move(event.clientX, event.clientY);
      return;
    }
    if (!pending || event.pointerId !== pending.pointerId) return;
    const distance = Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY);
    if (pending.touch) {
      if (distance > TOUCH_TOLERANCE_PX) cancel(); // it's a scroll, not a hold
    } else if (distance > DRAG_THRESHOLD_PX) {
      const state = pending;
      pending = null;
      begin(state, event.clientX, event.clientY);
    }
  }, { signal });

  window.addEventListener('pointerup', (event) => {
    if (drag && event.pointerId === drag.pointerId) finish();
    else if (pending && event.pointerId === pending.pointerId) cancel();
  }, { signal });
  window.addEventListener('pointercancel', cancel, { signal });

  // While dragging on touch screens, stop the page from scrolling.
  window.addEventListener('touchmove', (event) => {
    if (drag) event.preventDefault();
  }, { passive: false, signal });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag) {
      event.preventDefault();
      cancel();
    }
  }, { signal });

  root.addEventListener('click', (event) => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, { capture: true, signal });

  root.addEventListener('contextmenu', (event) => {
    if (drag || pending?.touch) event.preventDefault();
  }, { signal });

  return {
    cancel,
    isDragging: () => Boolean(drag),
    destroy: () => {
      cancel();
      controller.abort();
    },
  };
}
