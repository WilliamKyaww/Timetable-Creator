// Desktop shell: runs Temporal in its own window instead of a browser tab.
// Usage: npm start        (run from source; Ctrl+R reloads after edits)
//        npm run dist     (build the Windows installer into dist/)
//
// The app is served from a private app://termwise/ address rather than a
// local port, so it never clashes with other dev servers. Data stays in
// localStorage, saved under %APPDATA%\Temporal.

import { app, BrowserWindow, ipcMain, Menu, nativeTheme, net, protocol, screen, shell } from 'electron';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { registerGoogleCalendar } from './google/index.js';

const ROOT = app.getAppPath();
// The origin and app ID keep the app's original name, Termwise. The origin
// decides which localStorage the page sees, and the ID ties the installer and
// taskbar to the existing install, so renaming either would lose data or
// leave a second copy installed.
const ORIGIN = 'app://termwise';
const APP_ID = 'io.github.williamkyaww.termwise';
const LEGACY_DATA_FOLDER = 'Termwise';

/**
 * Electron names the data folder after the app, so the rename to Temporal
 * would otherwise start from an empty planner. On the first launch after it,
 * move %APPDATA%\Termwise to %APPDATA%\Temporal. If the folder can't be moved
 * (an old copy is still open), keep using it where it is.
 */
function adoptLegacyDataFolder() {
  const current = app.getPath('userData');
  const legacy = join(app.getPath('appData'), LEGACY_DATA_FOLDER);
  if (!existsSync(legacy) || existsSync(join(current, 'Local Storage'))) return;
  try {
    renameSync(legacy, current);
  } catch {
    app.setPath('userData', legacy);
  }
}

// Must run before anything reads or creates the data folder.
adoptLegacyDataFolder();

const STATE_FILE = join(app.getPath('userData'), 'window-state.json');
const THEME_SETTINGS = ['system', 'light', 'dark'];
// Matches --bg-app in css/tokens.css, shown while the window resizes.
const BACKGROUND = { light: '#e8e8e4', dark: '#08080a' };

// Must run before the app is ready. "standard" and "secure" give the page a
// normal origin, so ES modules and localStorage work as they do over https.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let win = null;
let windowState = readWindowState();

function readWindowState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function saveWindowState() {
  try {
    writeFileSync(STATE_FILE, JSON.stringify(windowState));
  } catch {
    // Non-essential: the window just opens at the default size next time.
  }
}

/** Maps app://termwise/<path> to a file in the app folder, or null if it falls outside it. */
function resolveFile(url) {
  const { host, pathname } = new URL(url);
  if (host !== 'termwise') return null;
  const decoded = decodeURIComponent(pathname);
  const filePath = normalize(join(ROOT, decoded === '/' ? 'index.html' : decoded));
  return filePath.startsWith(ROOT + sep) ? filePath : null;
}

function notFound() {
  return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
}

/** True when enough of the saved window is on a connected screen to grab it. */
function isOnScreen(bounds) {
  return screen.getAllDisplays().some(({ workArea: area }) => (
    bounds.x < area.x + area.width - 100 && bounds.x + bounds.width > area.x + 100
    && bounds.y >= area.y - 10 && bounds.y < area.y + area.height - 100
  ));
}

function isExternalUrl(url) {
  return /^(https?|mailto):/i.test(url);
}

/** Keyboard shortcuts that the default menu would normally provide. */
function handleShortcut(event, input) {
  if (input.type !== 'keyDown') return;
  const ctrl = input.control || input.meta;
  const key = input.key.toLowerCase();
  const contents = win.webContents;
  let handled = true;
  if (input.key === 'F5' || (ctrl && key === 'r')) {
    if (input.shift) contents.reloadIgnoringCache();
    else contents.reload();
  } else if (input.key === 'F12' || (ctrl && input.shift && key === 'i')) {
    contents.toggleDevTools();
  } else if (ctrl && (key === '=' || key === '+')) {
    contents.setZoomLevel(Math.min(contents.getZoomLevel() + 0.5, 5));
  } else if (ctrl && key === '-') {
    contents.setZoomLevel(Math.max(contents.getZoomLevel() - 0.5, -5));
  } else if (ctrl && key === '0') {
    contents.setZoomLevel(0);
  } else {
    handled = false;
  }
  if (handled) event.preventDefault();
}

function createWindow() {
  const { bounds, maximized } = windowState;
  const saved = bounds && isOnScreen(bounds) ? bounds : {};

  win = new BrowserWindow({
    width: saved.width || 1400,
    height: saved.height || 900,
    x: saved.x,
    y: saved.y,
    minWidth: 800,
    minHeight: 560,
    title: 'Temporal',
    icon: join(ROOT, 'assets', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? BACKGROUND.dark : BACKGROUND.light,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
    },
  });

  if (maximized) win.maximize();
  win.once('ready-to-show', () => win.show());

  const contents = win.webContents;
  contents.on('before-input-event', handleShortcut);
  contents.on('did-change-theme-color', (_event, colour) => {
    if (colour) win.setBackgroundColor(colour);
  });

  // Links in notes open in the default browser, never inside the app.
  contents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    if (isExternalUrl(url)) shell.openExternal(url);
  });

  win.on('close', () => {
    windowState = { ...windowState, bounds: win.getNormalBounds(), maximized: win.isMaximized() };
    saveWindowState();
  });
  win.on('closed', () => {
    win = null;
  });

  win.loadURL(`${ORIGIN}/`);
}

// One window only, so two copies can't overwrite each other's data.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
    Menu.setApplicationMenu(null);
    // Temporal needs no camera, notifications, location, etc.
    app.on('web-contents-created', (_event, webContents) => {
      webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    });

    // Start with the last theme so the title bar matches before the page loads.
    if (THEME_SETTINGS.includes(windowState.theme)) nativeTheme.themeSource = windowState.theme;

    protocol.handle('app', (request) => {
      const filePath = resolveFile(request.url);
      if (!filePath) return notFound();
      return net.fetch(pathToFileURL(filePath).toString()).catch(notFound);
    });

    // The page reports its theme setting so the Windows title bar follows it.
    ipcMain.on('set-theme', (event, setting) => {
      if (!event.senderFrame?.url.startsWith(`${ORIGIN}/`) || !THEME_SETTINGS.includes(setting)) return;
      nativeTheme.themeSource = setting;
      windowState.theme = setting;
    });

    // Signing in to Google and syncing the Temporal calendar (Settings → Google Calendar).
    registerGoogleCalendar({ origin: ORIGIN, appRoot: ROOT, getWindow: () => win });

    createWindow();
  });

  app.on('window-all-closed', () => app.quit());
}
