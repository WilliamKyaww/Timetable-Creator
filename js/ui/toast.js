// Toast notifications. The region is a manual popover so toasts render in the
// top layer and stay visible above open dialogs.

import { html } from '../lib/html.js';
import { icon } from './icons.js';

const DEFAULT_DURATION = 4200;
const MAX_VISIBLE = 4;
const ICONS = { success: 'check-circle', error: 'alert', info: 'info' };
const supportsPopover = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;

let region = null;

function getRegion() {
  if (region) return region;
  region = document.getElementById('toast-region');
  return region;
}

function bringToFront() {
  const el = getRegion();
  if (!supportsPopover || !el.hasAttribute('popover')) return;
  // Re-showing moves the popover above any dialog opened since.
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
}

function hideRegionIfEmpty() {
  const el = getRegion();
  if (!el.children.length && supportsPopover && el.matches(':popover-open')) el.hidePopover();
}

function dismiss(toastEl) {
  if (!toastEl.isConnected || toastEl.classList.contains('is-leaving')) return;
  toastEl.classList.add('is-leaving');
  setTimeout(() => {
    toastEl.remove();
    hideRegionIfEmpty();
  }, 160);
}

/**
 * Shows a toast.
 * @param {string} message
 * @param {{type?: 'success'|'error'|'info', action?: {label: string, onClick: Function}, duration?: number}} [options]
 */
export function toast(message, { type = 'success', action = null, duration = DEFAULT_DURATION } = {}) {
  const el = getRegion();
  if (!el) return;
  const toastEl = document.createElement('div');
  toastEl.className = `toast toast--${type}`;
  toastEl.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toastEl.innerHTML = html`
    <span class="toast__icon">${icon(ICONS[type] || 'info')}</span>
    <span class="toast__message">${message}</span>
    ${action && html`<button type="button" class="toast__action">${action.label}</button>`}
    <button type="button" class="toast__close" aria-label="Dismiss notification">${icon('x')}</button>
  `;

  toastEl.querySelector('.toast__close').addEventListener('click', () => dismiss(toastEl));
  toastEl.querySelector('.toast__action')?.addEventListener('click', () => {
    action.onClick();
    dismiss(toastEl);
  });

  let timer = setTimeout(() => dismiss(toastEl), duration);
  toastEl.addEventListener('mouseenter', () => clearTimeout(timer));
  toastEl.addEventListener('mouseleave', () => {
    timer = setTimeout(() => dismiss(toastEl), duration / 2);
  });

  el.append(toastEl);
  while (el.children.length > MAX_VISIBLE) el.firstElementChild.remove();
  bringToFront();
}

/** Toast with an Undo button. */
export function undoToast(message, undo) {
  toast(message, {
    action: { label: 'Undo', onClick: () => { undo(); toast('Change undone', { type: 'info', duration: 2200 }); } },
    duration: 6000,
  });
}
