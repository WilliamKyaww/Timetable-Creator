// Run the real Chromium renderer in hidden windows and a disposable profile.
// Never import electron/main.js: it adopts the user's Temporal data directory.
const { app, BrowserWindow, net, protocol } = require('electron');
const { mkdirSync, mkdtempSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve, sep } = require('node:path');
const { pathToFileURL } = require('node:url');
const root = resolve(__dirname, '..');
const captures = join(root, 'dist', 'calendar-review');
app.setPath('userData', mkdtempSync(join(tmpdir(), 'temporal-calendar-tests-')));
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);
const failures = [];
let win;
const run = (code) => win.webContents.executeJavaScript(code);
const suite = (method) => run(`import('/tests/calendar-ui-browser.js').then(suite => suite.${method}())`);
const reload = async () => {
  const loaded = new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  win.webContents.reload();
  await loaded;
};
const capture = async (name) => {
  await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  writeFileSync(join(captures, name), (await win.webContents.capturePage()).toPNG());
};
const timeout = setTimeout(() => { console.error('UI tests exceeded 90 seconds.'); app.exit(1); }, 90000);

app.whenReady().then(async () => {
  protocol.handle('app', (request) => {
    const url = new URL(request.url);
    const path = resolve(root, `.${decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)}`);
    if (url.host !== 'temporal-test' || !path.startsWith(root + sep)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(path).toString());
  });
  win = new BrowserWindow({ show: false, width: 1440, height: 960, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, offscreen: true } });
  win.webContents.on('console-message', (details) => {
    if (details.level === 'error') failures.push(details.message);
  });
  try {
    await win.loadURL('app://temporal-test/');
    await suite('seedLegacy');
    await reload();
    console.log(await suite('runFlows'));
    await reload();
    console.log(await suite('checkReload'));
    mkdirSync(captures, { recursive: true });
    await run("document.documentElement.dataset.theme = 'light'");
    await suite('previewAssignment');
    await capture('assignment-desktop-light.png');
    await run("document.documentElement.dataset.theme = 'dark'");
    await capture('assignment-desktop-dark.png');
    await suite('previewEvent');
    await capture('event-desktop-dark.png');
    win.setContentSize(390, 844);
    await suite('previewAssignment');
    await capture('assignment-mobile-dark.png');
    await suite('previewEvent');
    await capture('event-mobile-dark.png');
    console.log(await suite('checkLayout'));
    win.setContentSize(1440, 960);
    await suite('previewCalendar');
    await capture('calendar-desktop-dark.png');
    console.log(await suite('checkNavigation'));
    if (failures.length) throw new Error(`Renderer errors: ${failures.join('\n')}`);
    console.log(`UI flows passed; review captures: ${captures}`);
    clearTimeout(timeout);
    app.exit(0);
  } catch (error) {
    console.error(error.stack || error);
    clearTimeout(timeout);
    app.exit(1);
  }
});
