// Settings → Google Calendar: connect a Google account, choose what's synced,
// and the one-time Google Cloud setup when the app has no OAuth client built in.

import {
  cancelGoogleConnect, configureGoogleSync, connectGoogle, describeGoogleSync, disconnectGoogle, googleStatus,
  googleSyncSupported, reopenGoogleSignIn, setGoogleClient, syncGoogleCalendar, syncedProfileId,
} from '../core/google-sync.js';
import { getData } from '../core/store.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { pluralise, readFileAsText } from '../lib/utils.js';
import { options } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export const GOOGLE_CALENDAR_URL = 'https://calendar.google.com/calendar/r';
const CLIENT_ID_PATTERN = /^[\w.-]+\.apps\.googleusercontent\.com$/;
const CONSOLE = {
  project: 'https://console.cloud.google.com/projectcreate',
  api: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com',
  auth: 'https://console.cloud.google.com/auth/overview',
  audience: 'https://console.cloud.google.com/auth/audience',
  client: 'https://console.cloud.google.com/auth/clients/create',
};

// Rendering -----------------------------------------------------------------------------

function alertBox(tone, content) {
  return html`
    <div class="gcal-alert gcal-alert--${tone}" role="${tone === 'error' ? 'alert' : 'status'}">
      ${icon('alert')}<div>${content}</div>
    </div>`;
}

function renderIntro() {
  return html`
    <p class="gcal-lead">Add your classes, events and deadlines to Google Calendar, so they’re on your phone and anywhere else you use Google.</p>
    <ul role="list" class="gcal-points">
      <li>${icon('calendar-plus')}<span>Temporal adds a calendar of its own, called <strong>Temporal</strong>. It can’t see or change your other calendars.</span></li>
      <li>${icon('refresh')}<span>Changes you make in Temporal reach Google Calendar a few seconds later.</span></li>
      <li>${icon('lock')}<span>You sign in with Google in your browser. Temporal never sees your password, and your sign-in stays on this computer.</span></li>
    </ul>`;
}

function renderDisconnected(status) {
  return html`
    ${renderIntro()}
    ${status.error && alertBox('error', status.error)}
    ${status.clientConfigured
      ? html`
        <div class="gcal-actions">
          <button type="button" class="btn btn--primary" data-google="connect" id="gcal-connect">${icon('link')}Connect Google Calendar</button>
          ${status.clientSource === 'custom' && html`<button type="button" class="btn btn--ghost btn--sm" data-google="setup">Change Google Cloud client</button>`}
        </div>`
      : html`
        <div class="gcal-setup-callout">
          <div>
            <strong>Set up once, then connect</strong>
            <p class="muted-text">Temporal talks to Google straight from your computer, with no server in between, so it needs a free Google Cloud client ID. It takes about five minutes, and you only do it once.</p>
          </div>
          <button type="button" class="btn btn--primary" data-google="setup" id="gcal-setup">Set up Google Calendar…</button>
        </div>`}`;
}

function renderConnecting() {
  return html`
    <div class="gcal-waiting" role="status">
      <span class="gcal-spinner" aria-hidden="true"></span>
      <div>
        <p class="gcal-waiting__title">Finish connecting in your browser</p>
        <p class="muted-text">Choose your Google account and allow Temporal to manage its calendar. This page updates by itself when you’re done.</p>
      </div>
    </div>
    <p class="gcal-hint">${icon('info')}<span>If Google says it hasn’t verified the app, choose <strong>Advanced</strong>, then <strong>Go to Temporal (unsafe)</strong>. That’s normal for an app you set up yourself in Google Cloud.</span></p>
    <div class="gcal-actions">
      <button type="button" class="btn btn--secondary btn--sm" data-google="reopen" id="gcal-reopen">${icon('external-link')}Open the sign-in page again</button>
      <button type="button" class="btn btn--ghost btn--sm" data-google="cancel" id="gcal-cancel">Cancel</button>
    </div>`;
}

function optionRow(id, label, description, control) {
  return html`
    <div class="setting-row">
      <div class="setting-row__text">
        <label class="setting-row__label" for="${id}">${label}</label>
        <p class="setting-row__description">${description}</p>
      </div>
      <div class="setting-row__control">${control}</div>
    </div>`;
}

function renderConnected(status) {
  const { profiles } = getData();
  const { label, tone } = describeGoogleSync(status);
  return html`
    <div class="gcal-account">
      <span class="gcal-account__icon gcal-account__icon--${tone}" aria-hidden="true">${icon(tone === 'warn' ? 'alert' : tone === 'busy' ? 'refresh' : 'check')}</span>
      <div class="gcal-account__text">
        <strong>Connected to ${status.email || 'your Google account'}</strong>
        <span class="gcal-account__status" data-google-when>${label}</span>
      </div>
      <div class="gcal-actions">
        <button type="button" class="btn btn--secondary btn--sm" data-google="sync" id="gcal-sync" ${status.syncing ? 'disabled' : ''}>
          ${icon('refresh', { className: status.syncing ? 'is-spinning' : '' })}${status.syncing ? 'Syncing…' : 'Sync now'}
        </button>
        <a class="btn btn--ghost btn--sm" href="${GOOGLE_CALENDAR_URL}" target="_blank" rel="noreferrer">${icon('external-link')}Open Google Calendar</a>
      </div>
    </div>
    ${status.error && alertBox('warning', status.error)}
    ${!status.remembered && alertBox('warning', 'Windows couldn’t store your Google sign-in securely, so you’ll need to connect again the next time you open Temporal.')}
    <div class="gcal-options">
      ${profiles.length > 1 && optionRow('gcal-profile', 'Profile', 'Whose timetable goes to Google Calendar.', html`
        <select class="select select--sm" id="gcal-profile" data-google-option="profileId">
          ${options(profiles.map((profile) => ({ id: profile.id, label: profile.name })), syncedProfileId())}
        </select>`)}
      ${optionRow('gcal-classes', 'Classes', 'Lectures, labs, tutorials and exams from your timetable. Untick Add to Calendar on a class to leave it out.', html`
        <input type="checkbox" class="switch" id="gcal-classes" data-google-option="includeClasses" ${status.includeClasses ? 'checked' : ''}>`)}
      ${optionRow('gcal-tasks', 'Deadlines and tasks', 'Assignment deadlines and tasks with a due date.', html`
        <input type="checkbox" class="switch" id="gcal-tasks" data-google-option="includeTasks" ${status.includeTasks ? 'checked' : ''}>`)}
    </div>
    <p class="gcal-note">Everything else on your Calendar page goes to Google too, such as personal events and meetings. Make changes in Temporal: anything edited in Google Calendar is replaced the next time that item syncs.</p>
    <div class="gcal-footer">
      <button type="button" class="btn btn--danger-ghost btn--sm" data-google="disconnect" id="gcal-disconnect">Disconnect</button>
    </div>`;
}

function renderReconnect(status) {
  return html`
    ${alertBox('warning', html`
      <strong>Sign in to Google again to keep syncing</strong>
      <p>${status.error || 'Google access has expired or was removed.'} Your Temporal calendar is still in Google Calendar, but it won’t update until you reconnect.</p>`)}
    <div class="gcal-actions">
      <button type="button" class="btn btn--primary" data-google="connect" id="gcal-connect">${icon('link')}Reconnect${status.email ? ` ${status.email}` : ''}</button>
      ${status.clientSource === 'custom' && html`<button type="button" class="btn btn--ghost btn--sm" data-google="setup">Change Google Cloud client</button>`}
      <button type="button" class="btn btn--ghost btn--sm" data-google="disconnect">Disconnect</button>
    </div>`;
}

function renderBody() {
  if (!googleSyncSupported) return html`<p class="muted-text">Google Calendar sync works in the Temporal desktop app.</p>`;
  const status = googleStatus();
  if (!status) return html`<p class="muted-text">Checking Google Calendar…</p>`;
  if (status.state === 'connecting') return renderConnecting();
  if (status.state === 'connected') return renderConnected(status);
  if (status.state === 'reconnect') return renderReconnect(status);
  return renderDisconnected(status);
}

export function renderGoogleSection() {
  return html`
    <section class="card settings-section" id="settings-google" aria-labelledby="set-google">
      <div class="card__header">
        <h2 class="card__title" id="set-google">${icon('cloud')}Google Calendar</h2>
        <span class="card__subtitle">Your timetable and deadlines on your phone</span>
      </div>
      <div class="card__body gcal" data-google-body>${renderBody()}</div>
    </section>`;
}

/** Re-renders just the Google Calendar card, e.g. when the sync status changes. */
export function refreshGoogleSection(root) {
  const body = root?.querySelector('[data-google-body]');
  if (body) renderPreservingFocus(body, renderBody().toString());
}

// Actions -------------------------------------------------------------------------------

function openGoogleCalendar() {
  window.open(GOOGLE_CALENDAR_URL, '_blank', 'noreferrer');
}

function describeChanges(result) {
  const parts = [
    result.created && `${result.created} added`,
    result.updated && `${result.updated} changed`,
    result.deleted && `${result.deleted} removed`,
  ].filter(Boolean);
  return parts.length ? `Google Calendar updated: ${parts.join(', ')}` : `Google Calendar is up to date (${pluralise(result.total, 'item')})`;
}

async function connect() {
  const result = await connectGoogle();
  if (!result.ok) {
    if (!result.silent) toast(result.error, { type: result.kind === 'cancelled' ? 'info' : 'error', duration: 8000 });
    return;
  }
  toast(`Connected${result.email ? ` as ${result.email}` : ''}. Adding your Temporal calendar to Google…`, { type: 'info' });
  const sync = await syncGoogleCalendar({ force: true });
  if (sync?.ok) {
    toast(`Your Temporal calendar is in Google Calendar, with ${pluralise(sync.total, 'item')}.`, {
      action: { label: 'Open', onClick: openGoogleCalendar },
      duration: 8000,
    });
  } else if (sync) {
    toast(sync.error, { type: 'error', duration: 8000 });
  }
}

async function syncNow() {
  const result = await syncGoogleCalendar({ force: true });
  if (!result) return;
  if (!result.ok) toast(result.error, { type: 'error', duration: 8000 });
  else if (result.failed) toast(`${pluralise(result.failed, 'item')} couldn’t be added to Google Calendar.`, { type: 'error', duration: 8000 });
  else toast(describeChanges(result));
}

async function disconnect() {
  const connected = googleStatus()?.state === 'connected';
  const answer = await confirmDialog({
    title: 'Disconnect Google Calendar?',
    message: connected
      ? 'Temporal will stop updating Google Calendar and forget your Google sign-in on this computer.'
      : 'Temporal will forget your Google sign-in on this computer.',
    confirmLabel: 'Disconnect',
    checkbox: connected ? { label: 'Also delete the Temporal calendar from Google Calendar', checked: true } : null,
  });
  if (!answer) return;
  const deleteCalendar = Boolean(answer.checked);
  const result = await disconnectGoogle({ deleteCalendar });
  if (result.warning) toast(result.warning, { type: 'error', duration: 10000 });
  else toast(deleteCalendar ? 'Disconnected, and the Temporal calendar was removed from Google' : 'Disconnected from Google Calendar');
}

/** Returns true when the click was handled. */
export function handleGoogleClick(event) {
  const button = event.target.closest('[data-google]');
  if (!button) return false;
  const action = button.dataset.google;
  if (action === 'connect') connect();
  else if (action === 'cancel') cancelGoogleConnect();
  else if (action === 'reopen') reopenGoogleSignIn();
  else if (action === 'sync') syncNow();
  else if (action === 'disconnect') disconnect();
  else if (action === 'setup') openGoogleSetup();
  return true;
}

/** Returns true when the change was handled. */
export function handleGoogleChange(target) {
  const option = target.dataset.googleOption;
  if (!option) return false;
  configureGoogleSync({ [option]: target.type === 'checkbox' ? target.checked : target.value });
  return true;
}

// One-time Google Cloud setup --------------------------------------------------------

const link = (href, label) => html`<a href="${href}" target="_blank" rel="noreferrer">${label}${icon('external-link')}</a>`;

function setupSteps() {
  return html`
    <ol class="gcal-steps">
      <li>
        <strong>Create a Google Cloud project.</strong> ${link(CONSOLE.project, 'New project')}
        <span>Call it “Temporal” and choose <strong>Create</strong>. It’s free and doesn’t need billing.</span>
      </li>
      <li>
        <strong>Turn on the Google Calendar API.</strong> ${link(CONSOLE.api, 'Calendar API')}
        <span>Check that your new project is selected at the top, then choose <strong>Enable</strong>.</span>
      </li>
      <li>
        <strong>Set up sign-in.</strong> ${link(CONSOLE.auth, 'Google Auth Platform')}
        <span>Choose <strong>Get started</strong>. Enter “Temporal” as the app name and your email address, choose <strong>External</strong>, and finish.</span>
      </li>
      <li>
        <strong>Publish it.</strong> ${link(CONSOLE.audience, 'Audience')}
        <span>Choose <strong>Publish app</strong>. If it stays in “Testing”, Google signs Temporal out every 7 days.</span>
      </li>
      <li>
        <strong>Create the client.</strong> ${link(CONSOLE.client, 'New client')}
        <span>Choose <strong>Desktop app</strong> as the application type and choose <strong>Create</strong>. Download the JSON file straight away: Google only shows the client secret once.</span>
      </li>
    </ol>`;
}

export function openGoogleSetup() {
  const modal = openModal({
    title: 'Set up Google Calendar',
    subtitle: 'A one-time setup in Google Cloud, about five minutes',
    size: 'lg',
    form: true,
    className: 'gcal-setup',
    body: html`
      <p class="gcal-setup__intro">Google needs to know which app is asking for access, so you create a free <strong>OAuth client</strong> for Temporal in Google Cloud. Follow these steps in your browser, then come back here.</p>
      ${setupSteps()}
      <fieldset class="gcal-setup__client">
        <legend class="gcal-setup__legend">Add your client to Temporal</legend>
        <label class="btn btn--secondary btn--sm file-button">
          ${icon('upload')}Choose the downloaded JSON file…
          <input type="file" accept="application/json,.json" class="sr-only" data-google-client-file>
        </label>
        <p class="muted-text">Or copy the details from Google Cloud:</p>
        <div class="field">
          <label class="field__label" for="gcal-client-id">Client ID</label>
          <input class="input" id="gcal-client-id" name="clientId" autocomplete="off" spellcheck="false" placeholder="123456789-abc.apps.googleusercontent.com">
        </div>
        <div class="field">
          <label class="field__label" for="gcal-client-secret">Client secret</label>
          <input class="input" id="gcal-client-secret" name="clientSecret" type="password" autocomplete="off" spellcheck="false" placeholder="GOCSPX-…">
        </div>
        <p class="form-error-summary" data-google-setup-error role="alert" hidden></p>
      </fieldset>`,
    footer: html`
      <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
      <button type="submit" class="btn btn--primary">${icon('link')}Save and connect</button>`,
  });

  const { form } = modal;
  const errorBox = form.querySelector('[data-google-setup-error]');
  const showError = (message) => {
    errorBox.textContent = message;
    errorBox.hidden = !message;
  };

  form.querySelector('[data-google-client-file]').addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    let parsed;
    try {
      parsed = JSON.parse(await readFileAsText(file));
    } catch {
      showError('That file isn’t the JSON file from Google Cloud.');
      return;
    }
    if (parsed?.web) {
      showError('That’s a “Web application” client. Create a “Desktop app” client instead (step 5).');
      return;
    }
    const client = parsed?.installed;
    if (!client?.client_id) {
      showError('That file doesn’t contain a Google OAuth client.');
      return;
    }
    form.elements.clientId.value = client.client_id;
    form.elements.clientSecret.value = client.client_secret || '';
    showError(client.client_secret ? '' : 'This file has no client secret. Copy it from Google Cloud, or create a new client.');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const clientId = form.elements.clientId.value.trim();
    const clientSecret = form.elements.clientSecret.value.trim();
    if (!CLIENT_ID_PATTERN.test(clientId)) {
      showError('Enter the client ID from Google Cloud. It ends in .apps.googleusercontent.com.');
      form.elements.clientId.focus();
      return;
    }
    if (!clientSecret) {
      showError('Enter the client secret too. It starts with GOCSPX-.');
      form.elements.clientSecret.focus();
      return;
    }
    const result = await setGoogleClient({ clientId, clientSecret });
    if (!result.ok) {
      showError(result.error);
      return;
    }
    modal.close();
    connect();
  });
}
