// Global keyboard shortcuts. Views can handle their own keys by exposing
// `onKey(event)` (returning true when handled).

import { currentView, navigate } from '../core/router.js';
import { isTypingTarget } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { handleHistoryKeys } from './history.js';
import { openModal } from './modal.js';
import { runCreateAction } from './quick-add.js';
import { focusSearch } from './search.js';

const NAV_KEYS = ['dashboard', 'timetable', 'calendar', 'planner', 'tasks', 'modules', 'progress', 'notes', 'settings'];

const SHORTCUT_GROUPS = [
  {
    title: 'General',
    items: [
      [['Ctrl', 'K'], 'Search'],
      [['/'], 'Search'],
      [['N'], 'New task'],
      [['C'], 'New class'],
      [['E'], 'New event (study, gym, social…)'],
      [['Ctrl', 'Z'], 'Undo the last change'],
      [['Ctrl', 'Y'], 'Redo'],
      [['Ctrl', 'Shift', 'Z'], 'Redo (alternative)'],
      [['?'], 'Show keyboard shortcuts'],
      [['Esc'], 'Close dialog or menu'],
    ],
  },
  {
    title: 'Navigation',
    items: NAV_KEYS.map((route, index) => [[String(index + 1)], `Go to ${route.charAt(0).toUpperCase()}${route.slice(1)}`]),
  },
  {
    title: 'Timetable, calendar & planner',
    items: [
      [['←', '→'], 'Previous / next period'],
      [['T'], 'Jump to today'],
      [['M', 'W', 'D'], 'Month / week / day (calendar)'],
    ],
  },
  {
    title: 'Forms',
    items: [
      [['Ctrl', 'Enter'], 'Save'],
    ],
  },
];

export function openShortcutsDialog() {
  openModal({
    title: 'Keyboard shortcuts',
    size: 'md',
    body: html`
      <div class="shortcut-groups">
        ${SHORTCUT_GROUPS.map((group) => html`
          <section>
            <h3 class="field__label">${group.title}</h3>
            <dl class="shortcut-list">
              ${group.items.map(([keys, label]) => html`
                <dt>${label}</dt>
                <dd>${keys.map((key) => html`<kbd class="kbd">${key}</kbd>`)}</dd>`)}
            </dl>
          </section>`)}
      </div>`,
  });
}

export function initShortcuts() {
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    const mod = event.ctrlKey || event.metaKey;

    if (mod && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      focusSearch();
      return;
    }
    if (handleHistoryKeys(event)) return;
    if (mod || event.altKey) return;
    // A dialog that is animating closed no longer blocks shortcuts.
    if (isTypingTarget(event.target) || document.querySelector('dialog[open]:not(.is-closing)')) return;

    if (currentView()?.onKey?.(event)) {
      event.preventDefault();
      return;
    }

    const key = event.key;
    if (key === '/') {
      event.preventDefault();
      focusSearch();
    } else if (key === '?') {
      event.preventDefault();
      openShortcutsDialog();
    } else if (/^[1-9]$/.test(key)) {
      navigate(NAV_KEYS[Number(key) - 1]);
    } else if (key === 'n' || key === 'N') {
      event.preventDefault();
      runCreateAction('task');
    } else if (key === 'c' || key === 'C') {
      event.preventDefault();
      runCreateAction('class');
    } else if (key === 'e' || key === 'E') {
      event.preventDefault();
      runCreateAction('event');
    }
  });
}
