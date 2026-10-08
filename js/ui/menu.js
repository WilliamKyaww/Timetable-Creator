// Dropdown menus rendered as popovers (top layer, light-dismiss, Escape to close)
// with roving keyboard focus.

import { html } from '../lib/html.js';
import { icon } from './icons.js';

const supportsPopover = 'showPopover' in HTMLElement.prototype;
let activeMenu = null;
// Light-dismiss closes the menu before the anchor's click handler runs, so
// remember the last close to make a second click on the anchor a toggle.
let lastClosed = { anchor: null, time: 0 };
const REOPEN_GUARD_MS = 250;

function positionMenu(menu, anchor, align) {
  const rect = anchor.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const margin = 8;
  let top = rect.bottom + 6;
  if (top + menuRect.height > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - menuRect.height - 6);
  }
  let left = align === 'start' ? rect.left : rect.right - menuRect.width;
  left = Math.min(Math.max(margin, left), window.innerWidth - menuRect.width - margin);
  menu.style.top = `${top}px`;
  menu.style.left = `${left}px`;
}

export function closeActiveMenu() {
  activeMenu?.close();
}

/**
 * Opens a menu anchored to `anchor`.
 * Items: { label, icon?, hint?, danger?, checked?, toggle?, disabled?, swatch?, onSelect } | { separator: true }
 *   | { heading: 'Label' } | { swatches: [{ value, name }], selected, label, onSelect(value) } — a grid of colour choices.
 * `checked` makes an item one of a set of choices; with `toggle` it is an on/off switch instead.
 * A `disabled` item stays focusable (so its hint can explain why) but does nothing.
 */
export function openMenu(anchor, items, { align = 'end', label = 'Options' } = {}) {
  if (activeMenu?.anchor === anchor) {
    activeMenu.close();
    return null;
  }
  if (lastClosed.anchor === anchor && performance.now() - lastClosed.time < REOPEN_GUARD_MS) return null;
  closeActiveMenu();

  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', label);
  if (supportsPopover) menu.setAttribute('popover', 'auto');

  const actionable = [];
  menu.innerHTML = html`${items.map((item) => {
    if (item.separator) return html`<div class="menu__separator" role="separator"></div>`;
    if (item.heading) return html`<div class="menu__label" role="presentation">${item.heading}</div>`;
    if (item.swatches) {
      return html`
        <div class="menu__swatches" role="group" aria-label="${item.label || 'Colours'}">
          ${item.swatches.map((swatch) => {
            const index = actionable.push({ onSelect: () => item.onSelect(swatch.value) }) - 1;
            return html`<button type="button" class="menu__item menu__swatch" role="menuitemradio" tabindex="-1"
              aria-checked="${String(swatch.value === item.selected)}" aria-label="${swatch.name}" title="${swatch.name}"
              data-index="${index}" style="--swatch: ${swatch.value}"></button>`;
          })}
        </div>`;
    }
    const index = actionable.push(item) - 1;
    let role = 'menuitem';
    if (item.checked !== undefined) role = item.toggle ? 'menuitemcheckbox' : 'menuitemradio';
    return html`
      <button type="button" class="menu__item ${item.danger ? 'menu__item--danger' : ''}" role="${role}"
        ${item.checked !== undefined ? html`aria-checked="${item.checked ? 'true' : 'false'}"` : ''}
        ${item.disabled ? html`aria-disabled="true"` : ''}
        data-index="${index}" tabindex="-1">
        ${item.icon && icon(item.icon)}
        ${item.swatch && html`<span class="dot" style="--dot: ${item.swatch}"></span>`}
        <span>${item.label}</span>
        ${item.checked ? html`<span class="menu__item-hint">${icon('check')}</span>` : ''}
        ${item.hint && html`<span class="menu__item-hint">${item.hint}</span>`}
      </button>`;
  })}`;

  // Everything outside an open modal dialog is inert, so a menu opened from
  // inside a dialog must live inside that dialog to be clickable. Otherwise it
  // lives in <main> so it sits inside a landmark (it renders in the top layer).
  const host = [...document.querySelectorAll('dialog[open]')].pop() || document.querySelector('main') || document.body;
  host.append(menu);
  const buttons = [...menu.querySelectorAll('.menu__item')];

  let isOpen = true;
  const close = ({ restoreFocus = true } = {}) => {
    if (!isOpen) return;
    isOpen = false;
    lastClosed = { anchor, time: performance.now() };
    anchor.setAttribute('aria-expanded', 'false');
    if (supportsPopover && menu.matches(':popover-open')) menu.hidePopover();
    menu.remove();
    document.removeEventListener('pointerdown', onOutside, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('scroll', onViewportChange, true);
    if (activeMenu?.menu === menu) activeMenu = null;
    if (restoreFocus && document.contains(anchor)) anchor.focus({ preventScroll: true });
  };

  function onOutside(event) {
    if (!menu.contains(event.target) && !anchor.contains(event.target)) close({ restoreFocus: false });
  }
  function onViewportChange(event) {
    if (event.type === 'scroll' && menu.contains(event.target)) return;
    close({ restoreFocus: false });
  }

  menu.addEventListener('click', (event) => {
    const button = event.target.closest('.menu__item');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    const item = actionable[Number(button.dataset.index)];
    close();
    item?.onSelect?.();
  });

  menu.addEventListener('keydown', (event) => {
    const current = buttons.indexOf(document.activeElement);
    const moves = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: buttons.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      buttons[(moves[event.key] + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      close({ restoreFocus: false });
    }
  });

  if (supportsPopover) {
    menu.addEventListener('toggle', (event) => {
      if (event.newState === 'closed') close({ restoreFocus: false });
    });
    menu.showPopover();
  }
  anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'true');
  positionMenu(menu, anchor, align);
  document.addEventListener('pointerdown', onOutside, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('scroll', onViewportChange, true);
  buttons[0]?.focus({ preventScroll: true });

  activeMenu = { menu, anchor, close };
  return activeMenu;
}
