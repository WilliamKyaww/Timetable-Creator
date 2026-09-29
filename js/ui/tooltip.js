// Lightweight hover tooltips for elements with `data-tooltip`.
//
//   data-tooltip="Text\nSecond line"   lines are separated by \n; the first is bold
//   data-tooltip-mode="truncated"      only show when the text is visibly cut off
//   data-tooltip-label                 marks the child whose overflow is checked
//   data-tooltip-deep / -part          check several children (e.g. event blocks)
//   data-tooltip-placement="right"     default is above, flipping below if needed
//
// Tooltips repeat text that is already in the element (or its aria-label), so
// they are hidden from assistive technology.

import { escapeHtml } from '../lib/html.js';

const SHOW_DELAY_MS = 350;
const GAP_PX = 8;
const EDGE_PX = 8;

let tip = null;
let timer = null;
let current = null;

function isClipped(el) {
  if (!el.getClientRects().length) return true; // hidden (e.g. by a container query)
  return el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
}

function isTruncated(el) {
  if (el.hasAttribute('data-tooltip-deep')) {
    return el.scrollHeight > el.clientHeight + 1 || [...el.querySelectorAll('[data-tooltip-part]')].some(isClipped);
  }
  return isClipped(el.querySelector('[data-tooltip-label]') || el);
}

function position(el) {
  const rect = el.getBoundingClientRect();
  const box = tip.getBoundingClientRect();
  let left;
  let top;
  if (el.dataset.tooltipPlacement === 'right') {
    left = rect.right + GAP_PX;
    top = rect.top + rect.height / 2 - box.height / 2;
  } else {
    left = rect.left + rect.width / 2 - box.width / 2;
    top = rect.top - box.height - GAP_PX;
    if (top < EDGE_PX) top = rect.bottom + GAP_PX;
  }
  tip.style.left = `${Math.min(Math.max(EDGE_PX, left), window.innerWidth - box.width - EDGE_PX)}px`;
  tip.style.top = `${Math.min(Math.max(EDGE_PX, top), window.innerHeight - box.height - EDGE_PX)}px`;
}

function show(el) {
  const text = el.dataset.tooltip;
  if (!text || !el.isConnected || document.querySelector('dialog[open], .menu')) return;
  if (el.dataset.tooltipMode === 'truncated' && !isTruncated(el)) return;
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'tooltip';
    tip.setAttribute('aria-hidden', 'true');
    document.body.append(tip);
  }
  const [first, ...rest] = text.split('\n');
  tip.innerHTML = `<strong>${escapeHtml(first)}</strong>${rest.map((line) => `<span>${escapeHtml(line)}</span>`).join('')}`;
  tip.classList.add('is-visible');
  position(el);
}

function hide() {
  clearTimeout(timer);
  timer = null;
  current = null;
  tip?.classList.remove('is-visible');
}

function schedule(el, delay) {
  hide();
  current = el;
  timer = setTimeout(() => show(el), delay);
}

export function initTooltips() {
  document.addEventListener('pointerover', (event) => {
    if (event.pointerType !== 'mouse') return;
    const el = event.target.closest?.('[data-tooltip]');
    if (el === current) return;
    if (el) schedule(el, SHOW_DELAY_MS);
    else hide();
  });
  document.addEventListener('pointerout', (event) => {
    if (current && !current.contains(event.relatedTarget)) hide();
  });
  document.addEventListener('focusin', (event) => {
    const el = event.target.closest?.('[data-tooltip]');
    if (el && el.matches(':focus-visible')) schedule(el, 0);
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('keydown', (event) => event.key === 'Escape' && hide());
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
}
