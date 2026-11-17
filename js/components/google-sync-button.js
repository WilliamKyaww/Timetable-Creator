// A small Google Calendar status button for the Calendar page. It shows
// whether the Temporal calendar in Google is up to date, and opens
// Settings → Google Calendar. Hidden without the desktop shell.

import { describeGoogleSync, googleStatus, googleSyncSupported } from '../core/google-sync.js';
import { html } from '../lib/html.js';
import { icon } from '../ui/icons.js';

function buttonText() {
  const status = googleStatus();
  if (!status || status.state === 'disconnected') return { text: 'Not connected. Choose to add your calendar to Google.', tone: 'off' };
  const { label, tone } = describeGoogleSync(status);
  return { text: label, tone };
}

export function googleSyncButton() {
  if (!googleSyncSupported) return '';
  const { text, tone } = buttonText();
  return html`
    <a class="icon-btn icon-btn--bordered gcal-button gcal-button--${tone}" href="#/settings/google" data-google-button
      aria-label="Google Calendar: ${text}" data-tooltip="Google Calendar\n${text}">
      ${icon('cloud')}<span class="gcal-button__dot" aria-hidden="true"></span>
    </a>`;
}

/** Updates the button inside `root` when its status has changed. */
export function refreshGoogleSyncButton(root) {
  const button = root?.querySelector('[data-google-button]');
  if (!button) return;
  const { text, tone } = buttonText();
  if (button.dataset.tooltip === `Google Calendar\n${text}` && button.classList.contains(`gcal-button--${tone}`)) return;
  button.outerHTML = googleSyncButton().toString();
}
