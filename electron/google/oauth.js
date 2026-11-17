// Signing in to Google from the desktop app.
//
// This is Google's recommended flow for installed apps: the system browser
// opens Google's sign-in page, and Google sends the browser back to a one-off
// listener on 127.0.0.1 with a code that Temporal swaps for tokens. PKCE ties
// the code to this app instance, so an intercepted code is useless.
//
// No Electron imports here, so the tests can load this file under Node.

import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { GoogleError, OFFLINE_MESSAGE } from './errors.js';

const AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';

// The narrowest Calendar permission: Temporal can create calendars and manage
// the events on calendars it created, and can't see any other calendar.
export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
const SCOPES = ['openid', 'email', CALENDAR_SCOPE];
const SIGN_IN_TIMEOUT_MS = 10 * 60 * 1000;

const CLIENT_ID_PATTERN = /^[\w.-]+\.apps\.googleusercontent\.com$/;

/**
 * Reads an OAuth client from the JSON file Google Cloud downloads
 * ({ "installed": { "client_id", "client_secret" } }) or from
 * { clientId, clientSecret }. Returns null if it isn't a client.
 */
export function parseClientConfig(raw) {
  const source = raw?.installed || raw;
  if (!source || typeof source !== 'object') return null;
  const clientId = String(source.client_id ?? source.clientId ?? '').trim();
  const clientSecret = String(source.client_secret ?? source.clientSecret ?? '').trim();
  return CLIENT_ID_PATTERN.test(clientId) && clientSecret.length <= 200 ? { clientId, clientSecret } : null;
}

export function createPkce() {
  const verifier = randomBytes(48).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export function createState() {
  return randomBytes(24).toString('base64url');
}

export function buildAuthUrl({ clientId, redirectUri, challenge, state }) {
  const url = new URL(AUTH_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '),
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    // A refresh token lets Temporal keep syncing without asking again.
    access_type: 'offline',
    // Always show the account chooser, and always return a refresh token.
    prompt: 'select_account consent',
  }).toString();
  return url.toString();
}

/** Whether Google granted the calendar permission (people can untick it on the consent screen). */
export function hasCalendarScope(grantedScope) {
  return String(grantedScope || '').split(/\s+/).includes(CALENDAR_SCOPE);
}

/** The account's email address from an OpenID Connect ID token, or ''. */
export function emailFromIdToken(idToken) {
  try {
    const payload = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8'));
    return typeof payload.email === 'string' ? payload.email : '';
  } catch {
    return '';
  }
}

// The page the browser shows after Google sends it back ----------------------

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function resultPage(ok, title, message) {
  const light = ok ? '#1c8f57' : '#b02c2f';
  const dark = ok ? '#34b572' : '#ff9496';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Temporal</title>
<style>
:root { color-scheme: light dark; --bg: #e8e8e4; --card: #fff; --text: #1b1b1f; --muted: #52525c; --tone: ${light}; }
@media (prefers-color-scheme: dark) { :root { --bg: #08080a; --card: #1c1c21; --text: #ededf0; --muted: #a3a3ad; --tone: ${dark}; } }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--text);
  font: 15px/1.5 'Segoe UI', system-ui, sans-serif; }
main { max-width: 420px; margin: 24px; padding: 32px; border-radius: 18px; background: var(--card); text-align: center; }
.mark { display: grid; place-items: center; width: 44px; height: 44px; margin: 0 auto 16px; border-radius: 50%;
  background: color-mix(in srgb, var(--tone) 15%, transparent); color: var(--tone); font-size: 22px; font-weight: 700; }
h1 { margin: 0 0 8px; font-size: 20px; }
p { margin: 0; color: var(--muted); }
</style></head>
<body><main><div class="mark" aria-hidden="true">${ok ? '&#10003;' : '!'}</div>
<h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></main></body></html>`;
}

const PAGES = {
  success: () => resultPage(true, 'Temporal is connected', 'You can close this tab and go back to Temporal.'),
  cancelled: () => resultPage(false, 'Not connected', 'You cancelled signing in. You can close this tab and try again from Temporal.'),
  failed: (message) => resultPage(false, 'Couldn’t connect', `${message} You can close this tab and try again from Temporal.`),
  stale: () => resultPage(false, 'This sign-in link has expired', 'Go back to Temporal and choose Connect again.'),
};

function sendPage(response, status, body) {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'close',
  });
  response.end(body);
}

/**
 * Starts a one-off listener on a free port of 127.0.0.1 for Google's redirect.
 * Resolves once it's listening, with:
 *   redirectUri  to pass to Google
 *   code         a promise of { code, reply(ok, message) }; call reply() to
 *                tell the browser how it went once the code has been swapped
 *   close()      stops listening (rejects `code` as cancelled if still waiting)
 */
export function startLoopbackListener({ state, timeoutMs = SIGN_IN_TIMEOUT_MS }) {
  return new Promise((resolveListener, rejectListener) => {
    let settled = false;
    let settle;
    const code = new Promise((resolve, reject) => {
      settle = { resolve, reject };
    });
    // The caller may close before awaiting; don't report that as unhandled.
    code.catch(() => {});

    const fail = (error) => {
      if (settled) return;
      settled = true;
      settle.reject(error);
    };

    const server = createServer((request, response) => {
      const url = new URL(request.url, 'http://127.0.0.1');
      if (request.method !== 'GET' || url.pathname !== '/') {
        response.writeHead(404, { Connection: 'close' }).end();
        return;
      }
      if (settled || url.searchParams.get('state') !== state) {
        sendPage(response, 400, PAGES.stale());
        return;
      }
      settled = true;
      const error = url.searchParams.get('error');
      const authCode = url.searchParams.get('code');
      if (error || !authCode) {
        sendPage(response, 200, error === 'access_denied' ? PAGES.cancelled() : PAGES.failed('Google didn’t finish signing in.'));
        settle.reject(error === 'access_denied'
          ? new GoogleError('You cancelled signing in to Google.', 'cancelled')
          : new GoogleError(`Google sign-in failed (${error || 'no code returned'}).`, 'api'));
        return;
      }
      settle.resolve({
        code: authCode,
        reply: (ok, message = '') => sendPage(response, 200, ok ? PAGES.success() : PAGES.failed(message)),
      });
    });

    const timer = setTimeout(() => fail(new GoogleError('Signing in to Google timed out. Choose Connect to try again.', 'cancelled')), timeoutMs);
    const close = () => {
      clearTimeout(timer);
      fail(new GoogleError('Signing in was cancelled.', 'cancelled'));
      server.close();
      server.closeIdleConnections?.();
    };

    server.on('error', (error) => {
      clearTimeout(timer);
      rejectListener(new GoogleError('Temporal couldn’t start signing in. Try again.', 'api', { cause: error }));
    });
    server.listen(0, '127.0.0.1', () => {
      resolveListener({ redirectUri: `http://127.0.0.1:${server.address().port}`, code, close });
    });
  });
}

// Tokens ------------------------------------------------------------------------

async function postForm(url, params, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
    });
  } catch (error) {
    throw new GoogleError(OFFLINE_MESSAGE, 'network', { cause: error });
  }
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body;
  if (body.error === 'invalid_grant') {
    throw new GoogleError('Google access has expired or was removed.', 'auth', { status: response.status });
  }
  if (body.error === 'invalid_client' || body.error === 'unauthorized_client') {
    throw new GoogleError('Google didn’t accept the client ID or secret. Check the Google Cloud setup.', 'config', { status: response.status });
  }
  throw new GoogleError(body.error_description || `Google sign-in failed (${response.status}).`, 'api', { status: response.status });
}

function clientParams(client) {
  return client.clientSecret
    ? { client_id: client.clientId, client_secret: client.clientSecret }
    : { client_id: client.clientId };
}

/** Swaps the code from the redirect for { access_token, expires_in, refresh_token, scope, id_token }. */
export function exchangeCode({ client, code, verifier, redirectUri, fetch: fetchImpl = globalThis.fetch }) {
  return postForm(TOKEN_ENDPOINT, {
    ...clientParams(client),
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  }, fetchImpl);
}

/** A fresh { access_token, expires_in } from the stored refresh token. */
export function refreshAccessToken({ client, refreshToken, fetch: fetchImpl = globalThis.fetch }) {
  return postForm(TOKEN_ENDPOINT, {
    ...clientParams(client),
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  }, fetchImpl);
}

/** Withdraws Temporal's access in the Google account. Best effort: errors are ignored. */
export async function revokeToken(token, fetchImpl = globalThis.fetch) {
  try {
    await postForm(REVOKE_ENDPOINT, { token }, fetchImpl);
  } catch {
    // Already revoked, or offline: the token is forgotten locally either way.
  }
}
