// Google Calendar sync for the desktop shell.
//
// The page decides what belongs in Google Calendar (js/models/google-calendar.js)
// and sends it here; this side signs in, keeps the tokens and talks to Google.
// Tokens never reach the page: the refresh token is encrypted with Windows'
// own data protection (safeStorage) in %APPDATA%\Temporal\google-calendar.json.
//
// Which Google Cloud OAuth client to use, in order:
//   1. one entered in Settings → Google Calendar → Set up
//   2. electron/google-oauth.json bundled with the app (git-ignored), either
//      the JSON file Google Cloud downloads or { "clientId", "clientSecret" }

import { app, ipcMain, safeStorage, shell } from 'electron';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCalendarClient, reconcile } from './calendar-api.js';
import { GoogleError } from './errors.js';
import {
  buildAuthUrl, createPkce, createState, emailFromIdToken, exchangeCode, hasCalendarScope,
  parseClientConfig, refreshAccessToken, revokeToken, startLoopbackListener,
} from './oauth.js';

const CALENDAR_SUMMARY = 'Temporal';
const CALENDAR_DESCRIPTION = 'Classes, events and deadlines from Temporal. Make changes in Temporal: '
  + 'anything edited here is replaced when that item next syncs.';
const MAX_ITEMS = 5000;

const DEFAULT_CONFIG = {
  client: null, // { clientId, clientSecret } entered in Settings
  email: '',
  calendarId: null,
  profileId: null,
  includeClasses: true,
  includeTasks: true,
  refreshToken: null, // encrypted with safeStorage, base64
  needsReconnect: false,
  lastSync: null, // { at, total, created, updated, deleted, unchanged, failed }
  lastError: null,
};

const failure = (error) => ({
  ok: false,
  error: error?.message || 'Something went wrong.',
  kind: error?.kind || 'api',
});

/**
 * Registers the google:* IPC handlers. Call once the app is ready.
 * @param {{ origin: string, appRoot: string, getWindow: () => Electron.BrowserWindow | null }} options
 */
export function registerGoogleCalendar({ origin, appRoot, getWindow }) {
  const configPath = join(app.getPath('userData'), 'google-calendar.json');
  const bundledClient = readBundledClient(join(appRoot, 'electron', 'google-oauth.json'));
  let config = readConfig(configPath);
  let refreshToken = decrypt(config.refreshToken);
  // A token Windows can no longer decrypt (e.g. a restored profile) means signing in again.
  if (config.refreshToken && !refreshToken) config = { ...config, refreshToken: null, needsReconnect: true };
  let access = null; // { token, expiresAt }
  let refreshing = null;
  let signIn = null; // { authUrl, close } while the browser sign-in is open
  let syncing = false;
  let queue = Promise.resolve();

  function saveConfig(changes) {
    config = { ...config, ...changes };
    try {
      writeFileSync(`${configPath}.tmp`, JSON.stringify(config, null, 2));
      renameSync(`${configPath}.tmp`, configPath);
    } catch {
      // Kept in memory for this session.
    }
  }

  function currentClient() {
    const custom = parseClientConfig(config.client);
    if (custom) return { ...custom, source: 'custom' };
    return bundledClient ? { ...bundledClient, source: 'bundled' } : null;
  }

  function status() {
    const client = currentClient();
    let state = 'disconnected';
    if (signIn) state = 'connecting';
    else if (refreshToken) state = 'connected';
    else if (config.needsReconnect) state = 'reconnect';
    return {
      clientConfigured: Boolean(client),
      clientSource: client?.source || null,
      state,
      email: config.email,
      profileId: config.profileId,
      includeClasses: config.includeClasses,
      includeTasks: config.includeTasks,
      syncing,
      lastSync: config.lastSync,
      error: config.lastError,
      // False when Windows can't encrypt the token, so it's only kept until Temporal closes.
      remembered: safeStorage.isEncryptionAvailable(),
    };
  }

  function broadcast() {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send('google:status', status());
  }

  function focusWindow() {
    const win = getWindow();
    if (!win || win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }

  function forgetTokens(changes = {}) {
    refreshToken = null;
    access = null;
    saveConfig({ refreshToken: null, ...changes });
  }

  async function getAccessToken({ refresh = false } = {}) {
    if (!refresh && access && access.expiresAt > Date.now()) return access.token;
    refreshing ||= (async () => {
      const client = currentClient();
      if (!client || !refreshToken) throw new GoogleError('Google Calendar isn’t connected.', 'auth');
      const tokens = await refreshAccessToken({ client, refreshToken });
      access = { token: tokens.access_token, expiresAt: expiry(tokens) };
      return access.token;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  // Connecting ------------------------------------------------------------------

  async function connect({ profileId } = {}) {
    const client = currentClient();
    if (!client) return failure(new GoogleError('Set up a Google Cloud client first.', 'config'));
    // An earlier attempt still waiting for the browser ends quietly.
    const previous = signIn;
    signIn = null;
    previous?.close();

    const state = createState();
    const pkce = createPkce();
    let listener;
    try {
      listener = await startLoopbackListener({ state });
    } catch (error) {
      return failure(error);
    }
    const authUrl = buildAuthUrl({ clientId: client.clientId, redirectUri: listener.redirectUri, challenge: pkce.challenge, state });
    const attempt = { authUrl, close: listener.close };
    signIn = attempt;
    saveConfig({ lastError: null });
    broadcast();
    // If no browser opens, Settings offers "Open the sign-in page again".
    shell.openExternal(authUrl).catch(() => {});

    try {
      const { code, reply } = await listener.code;
      let tokens;
      try {
        tokens = await exchangeCode({ client, code, verifier: pkce.verifier, redirectUri: listener.redirectUri });
        if (!hasCalendarScope(tokens.scope)) {
          throw new GoogleError('Temporal needs permission to manage its own calendar. Choose Connect again and leave that box ticked.', 'scope');
        }
        if (!tokens.refresh_token) {
          throw new GoogleError('Google didn’t give Temporal lasting access. Choose Connect to try again.', 'api');
        }
        reply(true);
      } catch (error) {
        reply(false, error.message);
        throw error;
      }

      const email = emailFromIdToken(tokens.id_token);
      // Reconnecting the same account keeps its calendar; another account gets its own.
      const sameAccount = !config.email || !email || email.toLowerCase() === config.email.toLowerCase();
      refreshToken = tokens.refresh_token;
      access = { token: tokens.access_token, expiresAt: expiry(tokens) };
      saveConfig({
        refreshToken: encrypt(refreshToken),
        email,
        calendarId: sameAccount ? config.calendarId : null,
        profileId: (sameAccount && config.profileId) || profileId || null,
        lastSync: sameAccount ? config.lastSync : null,
        needsReconnect: false,
        lastError: null,
      });
      focusWindow();
      return { ok: true, email };
    } catch (error) {
      // Cancelled from Temporal, or replaced by a newer attempt.
      if (signIn !== attempt) return { ok: false, kind: 'cancelled', silent: true };
      if (error.kind !== 'cancelled') saveConfig({ lastError: error.message });
      return failure(error);
    } finally {
      listener.close();
      if (signIn === attempt) signIn = null;
      broadcast();
    }
  }

  function cancelConnect() {
    const attempt = signIn;
    signIn = null;
    attempt?.close();
    broadcast();
    return { ok: true };
  }

  function reopenSignIn() {
    if (signIn) shell.openExternal(signIn.authUrl).catch(() => {});
    return { ok: Boolean(signIn) };
  }

  async function disconnect({ deleteCalendar = false } = {}) {
    cancelConnect();
    await queue;
    let warning = null;
    if (deleteCalendar && config.calendarId && refreshToken) {
      try {
        await createCalendarClient({ getAccessToken }).deleteCalendar(config.calendarId);
      } catch (error) {
        warning = `The Temporal calendar couldn’t be removed from Google, so delete it in Google Calendar’s settings if you don’t want it. (${error.message})`;
      }
    }
    const token = refreshToken;
    const removed = deleteCalendar && !warning;
    // A kept calendar is remembered, so reconnecting the same account reuses it.
    forgetTokens({
      needsReconnect: false,
      lastSync: null,
      lastError: null,
      calendarId: removed ? null : config.calendarId,
      email: removed ? '' : config.email,
    });
    broadcast();
    if (token) await revokeToken(token);
    return { ok: true, warning };
  }

  // Options -----------------------------------------------------------------------

  function configure(options = {}) {
    const changes = {};
    if (typeof options.profileId === 'string' && options.profileId.length <= 100) changes.profileId = options.profileId;
    if (typeof options.includeClasses === 'boolean') changes.includeClasses = options.includeClasses;
    if (typeof options.includeTasks === 'boolean') changes.includeTasks = options.includeTasks;
    saveConfig(changes);
    broadcast();
    return { ok: true };
  }

  /** Saves the OAuth client entered in Settings, or removes it when given null. */
  function setClient(input) {
    if (refreshToken || signIn) {
      return failure(new GoogleError('Disconnect Google Calendar before changing the Google Cloud client.', 'config'));
    }
    const client = input === null ? null : parseClientConfig(input);
    if (input !== null && !client) {
      return failure(new GoogleError('That isn’t a Google OAuth client ID. It ends in .apps.googleusercontent.com.', 'config'));
    }
    // A calendar belongs to the client that created it, so a new client starts afresh.
    saveConfig({ client, calendarId: null, email: '', lastSync: null, lastError: null, needsReconnect: false });
    broadcast();
    return { ok: true };
  }

  // Syncing -----------------------------------------------------------------------

  async function ensureCalendar(client, timeZone) {
    if (config.calendarId) return config.calendarId;
    const calendar = await client.createCalendar({ summary: CALENDAR_SUMMARY, description: CALENDAR_DESCRIPTION, timeZone });
    saveConfig({ calendarId: calendar.id });
    return calendar.id;
  }

  async function runSync(payload) {
    if (!refreshToken) return failure(new GoogleError('Google Calendar isn’t connected.', 'auth'));
    const items = validItems(payload?.items);
    if (!items) return failure(new GoogleError('Temporal sent something it couldn’t sync.', 'api'));
    const timeZone = typeof payload.timeZone === 'string' && payload.timeZone ? payload.timeZone : 'UTC';

    syncing = true;
    broadcast();
    try {
      const client = createCalendarClient({ getAccessToken });
      let result;
      try {
        result = await reconcile(client, await ensureCalendar(client, timeZone), items);
      } catch (error) {
        if (error.kind !== 'notFound' && error.kind !== 'forbidden') throw error;
        // The calendar was deleted in Google, or belongs to another client: make a new one.
        saveConfig({ calendarId: null });
        result = await reconcile(client, await ensureCalendar(client, timeZone), items);
      }
      const { failures, ...counts } = result;
      saveConfig({
        lastSync: { at: new Date().toISOString(), ...counts },
        lastError: failures.length
          ? `${failures.length === 1 ? '1 item' : `${failures.length} items`} couldn’t be added to Google Calendar: ${failures[0].message}`
          : null,
      });
      return { ok: true, ...counts };
    } catch (error) {
      if (error.kind === 'auth' || error.kind === 'config') forgetTokens({ needsReconnect: true });
      saveConfig({ lastError: error.message });
      return failure(error);
    } finally {
      syncing = false;
      broadcast();
    }
  }

  /** One sync at a time; later requests wait their turn. */
  function sync(payload) {
    const run = queue.then(() => runSync(payload));
    queue = run.catch(() => {});
    return run;
  }

  const handlers = {
    'google:status': status,
    'google:connect': connect,
    'google:cancel-connect': cancelConnect,
    'google:reopen-sign-in': reopenSignIn,
    'google:disconnect': disconnect,
    'google:configure': configure,
    'google:set-client': setClient,
    'google:sync': sync,
  };
  for (const [channel, handler] of Object.entries(handlers)) {
    ipcMain.handle(channel, async (event, argument) => {
      if (!event.senderFrame?.url.startsWith(`${origin}/`)) return failure(new GoogleError('Not allowed.'));
      try {
        return await handler(argument);
      } catch (error) {
        return failure(error);
      }
    });
  }
}

function readConfig(path) {
  try {
    return { ...DEFAULT_CONFIG, ...JSON.parse(readFileSync(path, 'utf8')) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function readBundledClient(path) {
  try {
    return parseClientConfig(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return null;
  }
}

function expiry(tokens) {
  return Date.now() + (Number(tokens.expires_in) || 3600) * 1000 - 60 * 1000;
}

/** Encrypts the refresh token for storage, or null when Windows can't (it's then kept in memory only). */
function encrypt(token) {
  if (!token || !safeStorage.isEncryptionAvailable()) return null;
  return safeStorage.encryptString(token).toString('base64');
}

function decrypt(stored) {
  if (!stored) return null;
  try {
    return safeStorage.decryptString(Buffer.from(stored, 'base64'));
  } catch {
    return null;
  }
}

function validItems(items) {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return null;
  return items.filter((item) => item && typeof item.key === 'string' && item.key.length <= 200
    && item.body && typeof item.body === 'object' && !Array.isArray(item.body));
}
