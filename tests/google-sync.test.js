// The desktop shell's Google side: signing in, the Calendar API client and
// the sync. Google itself is replaced by fakes, so nothing leaves the machine.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { GoogleError } from '../electron/google/errors.js';
import { createCalendarClient, hashEvent, reconcile } from '../electron/google/calendar-api.js';
import {
  CALENDAR_SCOPE, buildAuthUrl, createPkce, emailFromIdToken, exchangeCode, hasCalendarScope,
  parseClientConfig, refreshAccessToken, startLoopbackListener,
} from '../electron/google/oauth.js';

/** An in-memory Google calendar behind the same interface as createCalendarClient(). */
function fakeCalendar({ reject = () => null } = {}) {
  const events = new Map();
  const calls = [];
  let nextId = 1;
  return {
    events,
    calls,
    async listEvents() {
      calls.push('list');
      return [...events.values()].map(({ id, recurringEventId, extendedProperties }) => ({ id, recurringEventId, extendedProperties }));
    },
    async insertEvent(_calendarId, body) {
      calls.push(`insert ${body.summary}`);
      const error = reject(body);
      if (error) throw error;
      const id = `g${nextId}`;
      nextId += 1;
      events.set(id, { ...body, id });
      return { id };
    },
    async updateEvent(_calendarId, id, body) {
      calls.push(`update ${body.summary}`);
      events.set(id, { ...body, id });
    },
    async deleteEvent(_calendarId, id) {
      calls.push(`delete ${id}`);
      events.delete(id);
    },
  };
}

const item = (key, summary, extra = {}) => ({ key, body: { summary, start: { date: '2026-10-12' }, end: { date: '2026-10-13' }, ...extra } });

test('sync creates, then leaves unchanged events alone, then updates and deletes', async () => {
  const calendar = fakeCalendar();
  const first = await reconcile(calendar, 'cal', [item('event:a', 'A'), item('event:b', 'B'), item('task:c', 'C')]);
  assert.deepEqual(first, { total: 3, created: 3, updated: 0, deleted: 0, unchanged: 0, failed: 0, failures: [] });
  const stored = [...calendar.events.values()].find((event) => event.summary === 'A');
  assert.deepEqual(stored.extendedProperties.private, { temporal: '1', temporalKey: 'event:a', temporalHash: hashEvent(item('event:a', 'A').body) });

  calendar.calls.length = 0;
  const again = await reconcile(calendar, 'cal', [item('event:a', 'A'), item('event:b', 'B'), item('task:c', 'C')]);
  assert.equal(again.unchanged, 3);
  assert.deepEqual(calendar.calls, ['list'], 'nothing is written when nothing changed');

  const changed = await reconcile(calendar, 'cal', [item('event:a', 'A renamed'), item('task:c', 'C')]);
  assert.deepEqual({ ...changed, failures: undefined }, { total: 2, created: 0, updated: 1, deleted: 1, unchanged: 1, failed: 0, failures: undefined });
  assert.deepEqual([...calendar.events.values()].map((event) => event.summary).sort(), ['A renamed', 'C']);
});

test('sync ignores single changed occurrences and removes duplicates', async () => {
  const calendar = fakeCalendar();
  await reconcile(calendar, 'cal', [item('event:a', 'A')]);
  const [original] = calendar.events.values();
  // Someone moved one week of the series in Google, and an interrupted sync left a copy.
  calendar.events.set('instance', { ...original, id: 'instance', recurringEventId: original.id });
  calendar.events.set('copy', { ...original, id: 'copy' });

  const result = await reconcile(calendar, 'cal', [item('event:a', 'A')]);
  assert.equal(result.deleted, 1);
  assert.ok(calendar.events.has('instance'), 'the moved occurrence is kept');
  assert.equal([...calendar.events.values()].filter((event) => !event.recurringEventId).length, 1);
});

test('one rejected event is reported without stopping the others; losing access stops the sync', async () => {
  const calendar = fakeCalendar({ reject: (body) => (body.summary === 'Bad' ? new GoogleError('Invalid recurrence rule', 'api', { status: 400 }) : null) });
  const result = await reconcile(calendar, 'cal', [item('event:a', 'A'), item('event:bad', 'Bad'), item('event:c', 'C')]);
  assert.equal(result.created, 2);
  assert.equal(result.failed, 1);
  assert.deepEqual(result.failures, [{ key: 'event:bad', message: 'Invalid recurrence rule' }]);

  const revoked = fakeCalendar({ reject: () => new GoogleError('Google access has expired or was removed.', 'auth', { status: 401 }) });
  await assert.rejects(reconcile(revoked, 'cal', [item('event:a', 'A')]), { kind: 'auth' });
});

// Calendar API client ---------------------------------------------------------------

function fakeFetch(responses) {
  const requests = [];
  const fetch = async (url, init = {}) => {
    requests.push({ url: String(url), method: init.method, headers: init.headers, body: init.body });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    const body = next.body === undefined ? null : JSON.stringify(next.body);
    return new Response(body, { status: next.status ?? 200 });
  };
  fetch.requests = requests;
  return fetch;
}

const noSleep = async () => {};

test('the API client refreshes an expired token once, and retries rate limits', async () => {
  const tokens = [];
  const fetch = fakeFetch([
    { status: 401, body: { error: { message: 'Invalid Credentials' } } },
    { status: 429, body: { error: { errors: [{ reason: 'rateLimitExceeded' }] } } },
    { status: 200, body: { id: 'new-event' } },
  ]);
  const client = createCalendarClient({
    fetch,
    sleep: noSleep,
    getAccessToken: async ({ refresh }) => {
      tokens.push(refresh);
      return refresh ? 'fresh' : 'stale';
    },
  });
  assert.deepEqual(await client.insertEvent('cal@group.calendar.google.com', { summary: 'A' }), { id: 'new-event' });
  assert.deepEqual(tokens, [false, true, true]);
  assert.equal(fetch.requests.length, 3);
  assert.equal(fetch.requests[2].headers.Authorization, 'Bearer fresh');
  assert.equal(fetch.requests[2].url, 'https://www.googleapis.com/calendar/v3/calendars/cal%40group.calendar.google.com/events?fields=id');
  assert.equal(fetch.requests[2].body, JSON.stringify({ summary: 'A' }));
});

test('the API client pages through events and reports a deleted calendar, lost access and no connection', async () => {
  const list = fakeFetch([
    { body: { items: [{ id: '1' }], nextPageToken: 'next' } },
    { body: { items: [{ id: '2' }] } },
  ]);
  const client = createCalendarClient({ fetch: list, sleep: noSleep, getAccessToken: async () => 'token' });
  assert.deepEqual((await client.listEvents('cal')).map((event) => event.id), ['1', '2']);
  const firstUrl = new URL(list.requests[0].url);
  assert.equal(firstUrl.searchParams.get('privateExtendedProperty'), 'temporal=1');
  assert.equal(new URL(list.requests[1].url).searchParams.get('pageToken'), 'next');

  const gone = createCalendarClient({ fetch: fakeFetch([{ status: 404, body: { error: { message: 'Not Found' } } }]), sleep: noSleep, getAccessToken: async () => 't' });
  await assert.rejects(gone.listEvents('cal'), { kind: 'notFound' });

  const revoked = createCalendarClient({
    fetch: fakeFetch([{ status: 401, body: {} }, { status: 401, body: {} }]), sleep: noSleep, getAccessToken: async () => 't',
  });
  await assert.rejects(revoked.listEvents('cal'), { kind: 'auth' });

  const offline = createCalendarClient({
    fetch: fakeFetch([new TypeError('fetch failed'), new TypeError('fetch failed')]), sleep: noSleep, getAccessToken: async () => 't',
  });
  await assert.rejects(offline.listEvents('cal'), { kind: 'network' });

  const errorFor = async (responses) => {
    const client = createCalendarClient({ fetch: fakeFetch(responses), sleep: noSleep, getAccessToken: async () => 't' });
    return client.listEvents('cal').then(() => null, (error) => error.kind);
  };
  const reasonBody = (reason) => ({ error: { message: reason, errors: [{ reason }] } });
  assert.equal(await errorFor([{ status: 403, body: reasonBody('insufficientPermissions') }]), 'auth', 'the calendar permission was withdrawn');
  assert.equal(await errorFor([{ status: 403, body: reasonBody('forbidden') }]), 'forbidden', 'another client’s calendar');
  assert.equal(await errorFor(Array.from({ length: 5 }, () => ({ status: 429, body: {} }))), 'network', 'still rate limited: try later');
  assert.equal(await errorFor([{ status: 400, body: reasonBody('invalid') }]), 'api');

  // Deleting something already deleted counts as done.
  const deleted = createCalendarClient({ fetch: fakeFetch([{ status: 410, body: {} }]), sleep: noSleep, getAccessToken: async () => 't' });
  assert.equal(await deleted.deleteEvent('cal', 'x'), null);
});

// Signing in ------------------------------------------------------------------------

test('client settings are read from Google’s downloaded JSON or from plain fields', () => {
  const id = '1234-abc.apps.googleusercontent.com';
  assert.deepEqual(parseClientConfig({ installed: { client_id: id, client_secret: 'GOCSPX-x', redirect_uris: ['http://localhost'] } }), { clientId: id, clientSecret: 'GOCSPX-x' });
  assert.deepEqual(parseClientConfig({ clientId: ` ${id} `, clientSecret: 's' }), { clientId: id, clientSecret: 's' });
  assert.equal(parseClientConfig({ clientId: 'not-a-client' }), null);
  assert.equal(parseClientConfig(null), null);
});

test('the sign-in link asks only for the app’s own calendars, with PKCE', () => {
  const { verifier, challenge } = createPkce();
  assert.ok(verifier.length >= 43 && verifier.length <= 128);
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));

  const url = new URL(buildAuthUrl({ clientId: 'id.apps.googleusercontent.com', redirectUri: 'http://127.0.0.1:5000', challenge, state: 'xyz' }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('scope'), `openid email ${CALENDAR_SCOPE}`);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('access_type'), 'offline');
  assert.equal(url.searchParams.get('state'), 'xyz');

  assert.ok(hasCalendarScope(`openid ${CALENDAR_SCOPE} https://www.googleapis.com/auth/userinfo.email`));
  assert.ok(!hasCalendarScope('openid email'));
  const payload = Buffer.from(JSON.stringify({ email: 'student@example.com' })).toString('base64url');
  assert.equal(emailFromIdToken(`header.${payload}.signature`), 'student@example.com');
  assert.equal(emailFromIdToken('rubbish'), '');
});

test('tokens are exchanged with the verifier, and a revoked refresh token means reconnecting', async () => {
  const client = { clientId: 'id.apps.googleusercontent.com', clientSecret: 'secret' };
  const fetch = fakeFetch([{ body: { access_token: 'a', refresh_token: 'r', expires_in: 3599, scope: CALENDAR_SCOPE } }]);
  const tokens = await exchangeCode({ client, code: 'c0de', verifier: 'v', redirectUri: 'http://127.0.0.1:5000', fetch });
  assert.equal(tokens.refresh_token, 'r');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(fetch.requests[0].body)), {
    client_id: client.clientId, client_secret: 'secret', code: 'c0de', code_verifier: 'v',
    redirect_uri: 'http://127.0.0.1:5000', grant_type: 'authorization_code',
  });

  const revoked = fakeFetch([{ status: 400, body: { error: 'invalid_grant', error_description: 'Token has been expired or revoked.' } }]);
  await assert.rejects(refreshAccessToken({ client, refreshToken: 'r', fetch: revoked }), { kind: 'auth' });
  const offline = fakeFetch([new TypeError('fetch failed')]);
  await assert.rejects(refreshAccessToken({ client, refreshToken: 'r', fetch: offline }), { kind: 'network' });
});

test('the loopback listener accepts only the matching sign-in and shows the result', async () => {
  const listener = await startLoopbackListener({ state: 'expected' });
  assert.match(listener.redirectUri, /^http:\/\/127\.0\.0\.1:\d+$/);

  const stale = await fetch(`${listener.redirectUri}/?state=other&code=abc`);
  assert.equal(stale.status, 400);

  const pending = fetch(`${listener.redirectUri}/?state=expected&code=abc`);
  const { code, reply } = await listener.code;
  assert.equal(code, 'abc');
  reply(true);
  const response = await pending;
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Temporal is connected/);
  listener.close();

  const cancelled = await startLoopbackListener({ state: 's' });
  const page = await fetch(`${cancelled.redirectUri}/?state=s&error=access_denied`);
  assert.match(await page.text(), /Not connected/);
  await assert.rejects(cancelled.code, { kind: 'cancelled' });
  cancelled.close();

  const abandoned = await startLoopbackListener({ state: 's' });
  abandoned.close();
  await assert.rejects(abandoned.code, { kind: 'cancelled' });
});
