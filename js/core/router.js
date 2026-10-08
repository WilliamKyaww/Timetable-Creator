// Hash-based router (#/tasks, #/modules/mod_123). Hash routing keeps the app
// working from any static file server with no rewrite rules.
//
// A view is an object:
//   { title, mount(root, params), update?(params), render?(), unmount?() }
// `render` is called (batched per animation frame) whenever the store changes.

import { subscribe } from './store.js';

const APP_NAME = 'Temporal';
const DEFAULT_ROUTE = 'dashboard';
const views = new Map();
const routeListeners = new Set();

let container = null;
let current = { name: null, view: null, params: [] };
let renderQueued = false;

export function registerView(name, view) {
  views.set(name, view);
}

export function navigate(path) {
  const target = `#/${path}`;
  if (location.hash === target) handleRoute();
  else location.hash = target;
}

export function currentRoute() {
  return { name: current.name, params: current.params };
}

export function currentView() {
  return current.view;
}

/** Re-renders the current view (e.g. after a cancelled drag). */
export function refreshView() {
  current.view?.render?.();
}

export function onRouteChange(listener) {
  routeListeners.add(listener);
}

function parseHash() {
  const path = location.hash.replace(/^#\/?/, '');
  const [name, ...params] = path.split('/').filter(Boolean).map(decodeURIComponent);
  return { name: name || DEFAULT_ROUTE, params };
}

function setDocumentTitle(view) {
  const title = typeof view.title === 'function' ? view.title() : view.title;
  document.title = title ? `${title} · ${APP_NAME}` : APP_NAME;
}

function handleRoute() {
  let { name, params } = parseHash();
  if (!views.has(name)) {
    name = DEFAULT_ROUTE;
    params = [];
    history.replaceState(null, '', `#/${DEFAULT_ROUTE}`);
  }
  const view = views.get(name);
  const isNewView = view !== current.view;

  if (isNewView) {
    const isInitial = !current.view;
    current.view?.unmount?.();
    container.innerHTML = '';
    container.scrollTop = 0;
    current = { name, view, params };
    view.mount(container, params);
    // Move focus to the new page heading so screen readers announce it.
    if (!isInitial && !document.querySelector('dialog[open]:not(.is-closing)')) {
      container.querySelector('h1[tabindex="-1"]')?.focus({ preventScroll: true });
    }
  } else {
    current = { name, view, params };
    if (view.update) view.update(params);
    else view.render?.();
  }

  setDocumentTitle(view);
  routeListeners.forEach((listener) => listener(current));
}

function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    current.view?.render?.();
    if (current.view) setDocumentTitle(current.view);
  });
}

export function initRouter(root) {
  container = root;
  window.addEventListener('hashchange', handleRoute);
  subscribe(scheduleRender);
  handleRoute();
}
