// Google Calendar API calls, and the sync that brings the Temporal calendar
// in line with what the app sends.
//
// The sync keeps no local record of what it created. Each event Temporal
// writes carries private extended properties: `temporalKey` (which record it
// came from, e.g. "event:evt_123") and `temporalHash` (a hash of what was
// written). A sync lists the calendar once, then inserts what's missing,
// rewrites what changed and deletes what's gone. Running it twice changes
// nothing, and an event or calendar deleted in Google is simply recreated.
//
// No Electron imports here, so the tests can load this file under Node.

import { createHash } from 'node:crypto';
import { GoogleError, OFFLINE_MESSAGE } from './errors.js';

const API = 'https://www.googleapis.com/calendar/v3';
const MAX_ATTEMPTS = 5;
const CONCURRENCY = 4;
// Bump to rewrite every event once, e.g. after changing what's stored on them.
const FORMAT_VERSION = 1;

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const backoff = (attempt) => Math.min(500 * 2 ** (attempt - 1), 8000) + Math.floor(Math.random() * 250);
const enc = encodeURIComponent;

function isRetryable(status, reason) {
  return status === 429 || status >= 500
    || (status === 403 && /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/.test(reason));
}

function apiError(status, data) {
  const reason = data?.error?.errors?.[0]?.reason || '';
  const message = data?.error?.message || `Google Calendar returned an error (${status}).`;
  if (status === 401) return new GoogleError('Google access has expired or was removed.', 'auth', { status });
  if (status === 403 && reason === 'insufficientPermissions') {
    return new GoogleError('Temporal no longer has permission to manage its Google calendar.', 'auth', { status });
  }
  // Still rate limited or failing after several tries: try again later.
  if (isRetryable(status, reason)) {
    return new GoogleError('Google Calendar is busy right now. Temporal will try again in a few minutes.', 'network', { status });
  }
  // e.g. a calendar made with a different Google Cloud client.
  if (status === 403) return new GoogleError(message, 'forbidden', { status });
  if (status === 404 || status === 410) return new GoogleError(message, 'notFound', { status });
  return new GoogleError(message, 'api', { status });
}

/**
 * A small Calendar API client. `getAccessToken({ refresh })` returns a valid
 * access token, getting a new one when `refresh` is true.
 */
export function createCalendarClient({ getAccessToken, fetch: fetchImpl = globalThis.fetch, sleep = defaultSleep }) {
  async function request(method, path, { query, body, ignore = [] } = {}) {
    const url = new URL(`${API}${path}`);
    if (query) Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));
    let refreshed = false;
    for (let attempt = 1; ; attempt += 1) {
      const token = await getAccessToken({ refresh: refreshed });
      let response;
      try {
        response = await fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch (error) {
        if (attempt < 2) {
          await sleep(backoff(attempt));
          continue;
        }
        throw new GoogleError(OFFLINE_MESSAGE, 'network', { cause: error });
      }
      if (response.status === 401 && !refreshed) {
        refreshed = true;
        continue;
      }
      if (ignore.includes(response.status)) return null;
      if (response.ok) return response.status === 204 ? null : response.json().catch(() => null);
      const data = await response.json().catch(() => ({}));
      if (isRetryable(response.status, data?.error?.errors?.[0]?.reason || '') && attempt < MAX_ATTEMPTS) {
        await sleep(backoff(attempt));
        continue;
      }
      throw apiError(response.status, data);
    }
  }

  return {
    createCalendar: ({ summary, description, timeZone }) => request('POST', '/calendars', {
      body: { summary, description, timeZone },
    }),
    deleteCalendar: (calendarId) => request('DELETE', `/calendars/${enc(calendarId)}`, { ignore: [404, 410] }),

    /** Every event Temporal wrote to the calendar (series, not their single occurrences). */
    async listEvents(calendarId) {
      const items = [];
      let pageToken = '';
      do {
        const page = await request('GET', `/calendars/${enc(calendarId)}/events`, {
          query: {
            maxResults: '2500',
            showDeleted: 'false',
            privateExtendedProperty: 'temporal=1',
            fields: 'nextPageToken,items(id,recurringEventId,extendedProperties/private)',
            ...(pageToken ? { pageToken } : {}),
          },
        });
        items.push(...(page?.items || []));
        pageToken = page?.nextPageToken || '';
      } while (pageToken);
      return items;
    },

    insertEvent: (calendarId, event) => request('POST', `/calendars/${enc(calendarId)}/events`, {
      body: event, query: { fields: 'id' },
    }),
    updateEvent: (calendarId, eventId, event) => request('PUT', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`, {
      body: event, query: { fields: 'id' },
    }),
    deleteEvent: (calendarId, eventId) => request('DELETE', `/calendars/${enc(calendarId)}/events/${enc(eventId)}`, {
      ignore: [404, 410],
    }),
  };
}

export function hashEvent(body) {
  return createHash('sha256').update(`${FORMAT_VERSION}:${JSON.stringify(body)}`).digest('base64url').slice(0, 32);
}

/** Runs `tasks` with limited concurrency. A fatal error stops new work and is rethrown. */
async function runPool(tasks, limit, worker) {
  let next = 0;
  let fatal = null;
  const run = async () => {
    while (!fatal && next < tasks.length) {
      const task = tasks[next];
      next += 1;
      try {
        await worker(task);
      } catch (error) {
        fatal = fatal || error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, run));
  if (fatal) throw fatal;
}

/**
 * Makes the calendar match `items` ([{ key, body }]). Returns counts:
 * { total, created, updated, deleted, unchanged, failed, failures }.
 * Losing access or the connection stops the sync and throws; an event that
 * Google rejects is counted in `failed` and the rest carry on.
 */
export async function reconcile(client, calendarId, items) {
  const existing = new Map();
  const duplicates = [];
  for (const event of await client.listEvents(calendarId)) {
    // A single occurrence someone changed in Google belongs to its series.
    if (event.recurringEventId) continue;
    const key = event.extendedProperties?.private?.temporalKey;
    if (!key) continue;
    if (existing.has(key)) duplicates.push(event);
    else existing.set(key, event);
  }

  const operations = [];
  const wanted = new Set();
  let unchanged = 0;
  for (const { key, body } of items) {
    if (wanted.has(key)) continue;
    wanted.add(key);
    const hash = hashEvent(body);
    const event = { ...body, extendedProperties: { private: { temporal: '1', temporalKey: key, temporalHash: hash } } };
    const current = existing.get(key);
    if (!current) {
      operations.push({ type: 'created', key, run: () => client.insertEvent(calendarId, event) });
    } else if (current.extendedProperties.private.temporalHash !== hash) {
      operations.push({ type: 'updated', key, run: () => client.updateEvent(calendarId, current.id, event) });
    } else {
      unchanged += 1;
    }
  }
  for (const [key, event] of existing) {
    if (!wanted.has(key)) operations.push({ type: 'deleted', key, run: () => client.deleteEvent(calendarId, event.id) });
  }
  for (const event of duplicates) {
    operations.push({ type: 'deleted', key: event.extendedProperties.private.temporalKey, run: () => client.deleteEvent(calendarId, event.id) });
  }

  const result = { total: wanted.size, created: 0, updated: 0, deleted: 0, unchanged, failed: 0, failures: [] };
  await runPool(operations, CONCURRENCY, async (operation) => {
    try {
      await operation.run();
      result[operation.type] += 1;
    } catch (error) {
      if (error.kind === 'auth' || error.kind === 'network') throw error;
      result.failed += 1;
      result.failures.push({ key: operation.key, message: error.message });
    }
  });
  return result;
}
