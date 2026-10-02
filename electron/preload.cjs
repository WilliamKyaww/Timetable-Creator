// Runs before the page, in a sandbox. Exposes only what the page needs from
// the desktop shell as window.termwiseDesktop. The page checks for it, so the
// same code still runs without the desktop shell.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('termwiseDesktop', {
  /** Makes the window's title bar follow the app's theme ('system', 'light' or 'dark'). */
  setTheme: (setting) => ipcRenderer.send('set-theme', setting),
});
