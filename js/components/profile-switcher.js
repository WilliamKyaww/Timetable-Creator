// Profile switcher: a button showing the active profile, a menu to switch
// between profiles, and the dialog for adding or editing one.

import { navigate } from '../core/router.js';
import { html } from '../lib/html.js';
import {
  COPY_OPTIONS, activeProfile, createProfile, getProfiles, nextProfileColour, profileInitial, switchProfile,
  updateProfile,
} from '../models/profiles.js';
import {
  applyErrors, bindColourPicker, colourPicker, options, readRadio, submitOnModEnter, trackDirty,
} from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { openMenu } from '../ui/menu.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export function profileAvatar(profile, { size = '' } = {}) {
  return html`<span class="profile-avatar ${size && `profile-avatar--${size}`}" style="--avatar: ${profile.colour}" aria-hidden="true">${profileInitial(profile)}</span>`;
}

/** The switcher button. `variant` is 'sidebar' (full width) or 'toolbar' (compact). */
export function profileSwitcherButton({ variant = 'toolbar' } = {}) {
  const profile = activeProfile();
  return html`
    <button type="button" class="profile-switch profile-switch--${variant}" data-profile-menu data-focus-key="profile-switch-${variant}"
      aria-label="Profile: ${profile.name}. Switch profile" title="Switch profile">
      ${profileAvatar(profile)}
      <span class="profile-switch__text">
        ${variant === 'sidebar' && html`<small>Profile</small>`}
        <span class="profile-switch__name">${profile.name}</span>
      </span>
      ${icon('chevron-down', { className: 'profile-switch__chevron' })}
    </button>`;
}

export function openProfileMenu(anchor) {
  const { id: activeId } = activeProfile();
  openMenu(anchor, [
    { heading: 'Switch profile' },
    ...getProfiles().map((profile) => ({
      label: profile.name,
      swatch: profile.colour,
      checked: profile.id === activeId,
      onSelect: () => {
        if (profile.id === activeId) return;
        switchProfile(profile.id);
        toast(`Switched to ${profile.name}`, { type: 'info', duration: 2400 });
      },
    })),
    { separator: true },
    { label: 'Add profile…', icon: 'plus', onSelect: () => openProfileForm() },
    { label: 'Manage profiles', icon: 'settings', onSelect: () => navigate('settings/profiles') },
  ], { label: 'Profiles', align: 'start' });
}

/** Add a new profile, or edit the name and colour of an existing one. */
export function openProfileForm({ profile = null } = {}) {
  const isEdit = Boolean(profile);
  const current = activeProfile();
  const modal = openModal({
    title: isEdit ? 'Edit profile' : 'Add profile',
    subtitle: isEdit ? '' : 'Each profile has its own timetable, tasks, modules and notes — handy for helping a friend get organised.',
    form: true,
    size: 'md',
    closeOnBackdrop: false,
    body: html`
      <div class="stack">
        <div class="field">
          <label class="field__label" for="pf-name">Name</label>
          <input class="input" id="pf-name" name="name" value="${profile?.name || ''}" placeholder="e.g. Alex" autocomplete="off" autofocus maxlength="40">
          <p class="field__error" data-error-for="name"></p>
        </div>
        <div class="field">
          <span class="field__label">Colour</span>
          ${colourPicker({ name: 'colour', value: profile?.colour || nextProfileColour(), label: 'Profile colour' })}
        </div>
        ${!isEdit && html`
          <div class="field">
            <label class="field__label" for="pf-copy">Start with</label>
            <select class="select" id="pf-copy" name="copy">${options(COPY_OPTIONS.map((option) => ({
              ...option,
              label: option.id === 'none' ? option.label : `${option.label} as ${current.name}`,
            })), 'none')}</select>
            <p class="field__hint">Copying is useful when you share a course; tasks and notes are never copied.</p>
          </div>`}
      </div>`,
    footer: html`
      <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
      <button type="submit" class="btn btn--primary">${isEdit ? 'Save' : 'Add and switch'}</button>`,
    isDirty: () => dirty.isDirty(),
  });

  const { form } = modal;
  const dirty = trackDirty(form);
  bindColourPicker(form);
  submitOnModEnter(form);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = form.elements.namedItem('name').value.trim();
    const taken = getProfiles().some((item) => item.id !== profile?.id && item.name.toLowerCase() === name.toLowerCase());
    const errors = {};
    if (!name) errors.name = 'Give the profile a name.';
    else if (taken) errors.name = 'Another profile already has that name.';
    if (!applyErrors(form, errors)) return;
    const colour = readRadio(form, 'colour') || nextProfileColour();
    dirty.reset();
    modal.close();
    if (isEdit) {
      updateProfile(profile.id, { name, colour });
      toast('Profile updated');
    } else {
      const created = createProfile({ name, colour, copy: form.elements.namedItem('copy').value });
      toast(`Switched to ${created.name}`);
    }
  });
  return modal;
}

/** Handles every switcher button in the app via one delegated listener. */
export function initProfileSwitcher() {
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-profile-menu]');
    if (button) openProfileMenu(button);
  });
}
