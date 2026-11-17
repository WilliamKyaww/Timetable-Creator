// Runs before the page, in a sandbox. Exposes only what the page needs from
// the desktop shell as window.temporalDesktop. The page checks for it, so the
// same code still runs without the desktop shell.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('temporalDesktop', {
  /** Makes the window's title bar follow the app's theme ('system', 'light' or 'dark'). */
  setTheme: (setting) => ipcRenderer.send('set-theme', setting),

  /**
   * Google Calendar sync (electron/google/). Every call resolves to a plain
   * object; failures are { ok: false, error, kind } rather than rejections.
   * Tokens stay in the desktop shell and are never passed to the page.
   */
  google: {
    status: () => ipcRenderer.invoke('google:status'),
    connect: (options) => ipcRenderer.invoke('google:connect', options),
    cancelConnect: () => ipcRenderer.invoke('google:cancel-connect'),
    reopenSignIn: () => ipcRenderer.invoke('google:reopen-sign-in'),
    disconnect: (options) => ipcRenderer.invoke('google:disconnect', options),
    configure: (options) => ipcRenderer.invoke('google:configure', options),
    setClient: (client) => ipcRenderer.invoke('google:set-client', client),
    sync: (payload) => ipcRenderer.invoke('google:sync', payload),
    /** Calls `callback(status)` whenever the connection or sync status changes. Returns an unsubscribe function. */
    onStatus: (callback) => {
      const listener = (_event, status) => callback(status);
      ipcRenderer.on('google:status', listener);
      return () => ipcRenderer.removeListener('google:status', listener);
    },
  },
});
