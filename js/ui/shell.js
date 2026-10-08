// Application chrome: sidebar navigation, mobile drawer and top bar actions.

import {
  describeMoment, isSimulated, onClockChange, useRealTime,
} from '../core/clock.js';
import { currentRoute, onRouteChange } from '../core/router.js';
import { subscribe } from '../core/store.js';
import { $, renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { now, todayISO } from '../lib/dates.js';
import { getModules } from '../models/modules.js';
import { tasksOnActiveBoards } from '../models/tasks.js';
import { updateSettings } from '../models/settings.js';
import { openModuleForm } from '../forms/module-form.js';
import { profileSwitcherButton } from '../components/profile-switcher.js';
import { icon } from './icons.js';
import { openQuickAddMenu } from './quick-add.js';
import { openShortcutsDialog } from './shortcuts.js';
import { currentTheme } from './theme.js';
import { focusSearch } from './search.js';
import { toast } from './toast.js';

const SIM_CLOCK_REFRESH_MS = 30 * 1000;

export const NAV_ITEMS = [
  { route: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { route: 'timetable', label: 'Timetable', icon: 'timetable' },
  { route: 'calendar', label: 'Calendar', icon: 'calendar' },
  { route: 'planner', label: 'Planner', icon: 'planner' },
  { route: 'tasks', label: 'Tasks', icon: 'tasks' },
  { route: 'modules', label: 'Modules', icon: 'modules' },
  { route: 'progress', label: 'Progress', icon: 'chart' },
  { route: 'notes', label: 'Notes', icon: 'notes' },
  { route: 'settings', label: 'Settings', icon: 'settings' },
];

const MOBILE_NAV_QUERY = window.matchMedia('(max-width: 1023px)');
const BRAND_MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="3" width="11" height="14" rx="3" fill="currentColor"/><rect x="18" y="3" width="11" height="8" rx="3" fill="currentColor" opacity=".7"/><rect x="18" y="14" width="11" height="15" rx="3" fill="currentColor" opacity=".9"/><rect x="3" y="20" width="11" height="9" rx="3" fill="currentColor" opacity=".6"/></svg>';

function taskCounts() {
  const today = todayISO();
  const open = tasksOnActiveBoards().filter((task) => task.status !== 'done');
  return { open: open.length, overdue: open.filter((task) => task.dueDate && task.dueDate < today).length };
}

function navLink(item, activeRoute) {
  const isActive = item.route === activeRoute;
  let count = '';
  if (item.route === 'tasks') {
    const { open, overdue } = taskCounts();
    if (overdue) count = html`<span class="nav-link__count nav-link__count--alert" title="${overdue} overdue">${overdue}</span>`;
    else if (open) count = html`<span class="nav-link__count" title="${open} open tasks">${open}</span>`;
  }
  return html`
    <a class="nav-link" href="#/${item.route}" data-focus-key="nav-${item.route}" ${isActive ? html`aria-current="page"` : ''}>
      ${icon(item.icon)}<span>${item.label}</span>${count}
    </a>`;
}

function renderSidebar() {
  const sidebar = $('#sidebar');
  const { name, params } = currentRoute();
  const modules = getModules();
  const mainItems = NAV_ITEMS.filter((item) => item.route !== 'settings');
  const settingsItem = NAV_ITEMS.find((item) => item.route === 'settings');

  renderPreservingFocus(sidebar, html`
    <div class="sidebar__profile">${profileSwitcherButton({ variant: 'sidebar' })}</div>
    <nav aria-label="Main">
      <ul role="list" class="nav-list">
        ${mainItems.map((item) => html`<li>${navLink(item, name)}</li>`)}
      </ul>
    </nav>
    <section class="sidebar__section" aria-labelledby="sidebar-modules-heading">
      <div class="sidebar__section-header">
        <span id="sidebar-modules-heading">Modules</span>
        <button type="button" class="icon-btn icon-btn--xs" data-action="new-module" aria-label="New module" title="New module">${icon('plus')}</button>
      </div>
      ${modules.length
        ? html`<ul role="list" class="nav-list">${modules.map((module) => html`
            <li><a class="sidebar__module" href="#/modules/${module.id}" data-focus-key="module-${module.id}"
              data-tooltip="${module.name}" data-tooltip-mode="truncated" data-tooltip-placement="right"
              ${name === 'modules' && params[0] === module.id ? html`aria-current="page"` : ''}>
              <span class="dot dot--square" style="--dot: ${module.colour}"></span>
              <span data-tooltip-label>${module.name}</span>
            </a></li>`)}</ul>`
        : html`<p class="sidebar__hint">No modules yet</p>`}
    </section>
    <div class="sidebar__footer">${navLink(settingsItem, name)}</div>
  `.toString());
}

function setNavOpen(open) {
  const app = $('#app');
  const toggle = $('[data-action="toggle-nav"]');
  app.classList.toggle('is-nav-open', open);
  $('.sidebar-backdrop').hidden = !open;
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  if (open) $('#sidebar .nav-link')?.focus();
}

/** A reminder in the top bar while a simulated date and time is set (Settings → Developer). */
function renderSimClock() {
  const slot = $('[data-sim-clock]');
  slot.hidden = !isSimulated();
  slot.innerHTML = isSimulated() ? html`
    <a class="sim-clock__label" href="#/settings/developer" title="Simulated date and time. Change it in Settings → Developer.">
      ${icon('clock')}<span>Simulated: ${describeMoment(now())}</span>
    </a>
    <button type="button" class="sim-clock__reset" data-action="real-time" aria-label="Use real time" title="Use real time">${icon('x')}</button>`.toString() : '';
}

function renderThemeToggle() {
  const button = $('[data-action="toggle-theme"]');
  const dark = currentTheme() === 'dark';
  button.innerHTML = icon(dark ? 'sun' : 'moon').toString();
  button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  button.title = dark ? 'Light mode' : 'Dark mode';
}

export function initShell() {
  $('[data-brand-mark]').innerHTML = BRAND_MARK;
  $('[data-action="toggle-nav"]').innerHTML = icon('menu').toString();
  $('[data-action="open-search"]').innerHTML = icon('search').toString();
  $('[data-action="quick-add"]').innerHTML = html`${icon('plus')}<span>New</span>`.toString();
  $('[data-action="shortcuts"]').innerHTML = icon('keyboard').toString();
  $('[data-action="shortcuts"]').title = 'Keyboard shortcuts (?)';
  renderThemeToggle();

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !button.closest('.topbar, .sidebar, .sidebar-backdrop')) return;
    switch (button.dataset.action) {
      case 'toggle-nav':
        setNavOpen(!$('#app').classList.contains('is-nav-open'));
        break;
      case 'close-nav':
        setNavOpen(false);
        break;
      case 'quick-add':
        openQuickAddMenu(button);
        break;
      case 'toggle-theme':
        updateSettings({ theme: currentTheme() === 'dark' ? 'light' : 'dark' });
        break;
      case 'shortcuts':
        openShortcutsDialog();
        break;
      case 'open-search':
        focusSearch();
        break;
      case 'new-module':
        openModuleForm();
        break;
      case 'real-time':
        useRealTime();
        toast('Back to real time');
        break;
      default:
    }
  });

  // Close the mobile drawer after navigating.
  $('#sidebar').addEventListener('click', (event) => {
    if (event.target.closest('a') && MOBILE_NAV_QUERY.matches) setNavOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && $('#app').classList.contains('is-nav-open')) {
      setNavOpen(false);
      $('[data-action="toggle-nav"]').focus();
    }
  });
  MOBILE_NAV_QUERY.addEventListener('change', () => setNavOpen(false));

  onRouteChange(renderSidebar);
  let queued = false;
  subscribe(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      renderSidebar();
      renderThemeToggle();
      renderSimClock();
    });
  });
  renderSimClock();
  onClockChange(renderSimClock);
  setInterval(renderSimClock, SIM_CLOCK_REFRESH_MS);
  trackStickyHeader($('#main'));
}

/**
 * Keeps content that is scrolled to or focused clear of the current view's
 * sticky header (.view-sticky), by giving the panel a matching scroll-padding.
 */
function trackStickyHeader(main) {
  let observed = null;
  const resizes = new ResizeObserver(() => {
    main.style.setProperty('--sticky-height', `${observed?.offsetHeight || 0}px`);
  });
  const update = () => {
    const header = main.querySelector('.view-sticky');
    if (header === observed) return;
    if (observed) resizes.unobserve(observed);
    observed = header;
    if (header) resizes.observe(header);
    else main.style.setProperty('--sticky-height', '0px');
  };
  new MutationObserver(update).observe(main, { childList: true, subtree: true });
  update();
}
