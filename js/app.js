// Application entry point.

import { initClock, onClockChange } from './core/clock.js';
import { initGoogleSync } from './core/google-sync.js';
import { currentView, initRouter, refreshView, registerView } from './core/router.js';
import { initStore, onSaveError } from './core/store.js';
import { now } from './lib/dates.js';
import { initProfileSwitcher } from './components/profile-switcher.js';
import { initSearch } from './ui/search.js';
import { initShell } from './ui/shell.js';
import { initShortcuts } from './ui/shortcuts.js';
import { initTheme } from './ui/theme.js';
import { initTooltips } from './ui/tooltip.js';
import { initHistoryControls } from './ui/history.js';
import { toast } from './ui/toast.js';
import calendarView from './views/calendar.js';
import dashboardView from './views/dashboard.js';
import modulesView from './views/modules.js';
import notesView from './views/notes.js';
import plannerView from './views/planner.js';
import progressView from './views/progress.js';
import settingsView from './views/settings.js';
import tasksView from './views/tasks.js';
import timetableView from './views/timetable.js';

const TICK_INTERVAL_MS = 30 * 1000;

/** Lets time-aware views refresh clocks, "now" lines and relative dates. */
function startTicker() {
  let lastMinute = now().getMinutes();
  setInterval(() => {
    const minute = now().getMinutes();
    if (minute === lastMinute) return;
    lastMinute = minute;
    // Don't re-render underneath an open dialog, menu or drag.
    if (document.querySelector('dialog[open]:not(.is-closing), .menu, .is-sorting, .is-dragging-event')) return;
    currentView()?.tick?.();
  }, TICK_INTERVAL_MS);
}

function start() {
  initClock();
  const { corrupted, persistent } = initStore();
  initTheme();
  initShell();
  initProfileSwitcher();
  initTooltips();
  initHistoryControls();
  initSearch(document.querySelector('[data-search]'));

  registerView('dashboard', dashboardView);
  registerView('timetable', timetableView);
  registerView('calendar', calendarView);
  registerView('planner', plannerView);
  registerView('tasks', tasksView);
  registerView('modules', modulesView);
  registerView('progress', progressView);
  registerView('notes', notesView);
  registerView('settings', settingsView);

  const main = document.getElementById('main');
  main.removeAttribute('aria-busy');
  initRouter(main);
  initShortcuts();
  startTicker();
  onClockChange(refreshView);
  initGoogleSync();

  onSaveError((message) => toast(message, { type: 'error', duration: 8000 }));
  if (corrupted) {
    toast('Your saved data could not be read, so a fresh planner was started. The unreadable copy was kept in storage.', { type: 'error', duration: 10000 });
  }
  if (!persistent) {
    toast('Storage is unavailable — changes will be lost when you close Temporal.', { type: 'error', duration: 10000 });
  }
}

start();
