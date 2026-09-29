// Accessible modal dialogs built on the native <dialog> element, which gives
// us focus trapping, Escape handling and an inert background for free.

import { focusFirst } from '../lib/dom.js';
import { html } from '../lib/html.js';
import { uid } from '../lib/utils.js';
import { icon } from './icons.js';

const CLOSE_ANIMATION_MS = 130;

/**
 * Opens a modal.
 *
 * @param {object} options
 * @param {string} options.title
 * @param {string} [options.subtitle]
 * @param {'sm'|'md'|'lg'|'xl'} [options.size]
 * @param {boolean} [options.form] Render the panel as a <form> (Enter submits).
 * @param {*} [options.body] Markup for the body.
 * @param {*} [options.footer] Markup for the footer; omitted when empty.
 * @param {() => boolean} [options.isDirty] When true, closing asks for confirmation.
 * @param {() => void} [options.onClose]
 * @param {boolean} [options.closeOnBackdrop]
 */
export function openModal({
  title,
  subtitle = '',
  size = 'md',
  form = false,
  body = '',
  footer = '',
  className = '',
  isDirty = null,
  onClose = null,
  closeOnBackdrop = true,
}) {
  const returnFocus = document.activeElement;
  const titleId = uid('modal-title');
  const dialog = document.createElement('dialog');
  dialog.className = `modal modal--${size} ${className}`.trim();
  dialog.setAttribute('aria-labelledby', titleId);

  const panelTag = form ? 'form' : 'div';
  dialog.innerHTML = `<${panelTag} class="modal__panel"${form ? ' novalidate' : ''}>${html`
    <header class="modal__header">
      <div class="modal__titles">
        <h2 class="modal__title" id="${titleId}">${title}</h2>
        ${subtitle && html`<p class="modal__subtitle">${subtitle}</p>`}
      </div>
      <button type="button" class="icon-btn icon-btn--sm modal__close" data-modal-close aria-label="Close dialog">${icon('x')}</button>
    </header>
    <div class="modal__body">${body}</div>
    ${footer && html`<footer class="modal__footer">${footer}</footer>`}
  `}</${panelTag}>`;

  document.body.append(dialog);

  let closed = false;
  const panel = dialog.firstElementChild;

  let cleanedUp = false;
  let closeTimer = null;
  let closeResult;

  const cleanUp = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    clearTimeout(closeTimer);
    if (dialog.open) dialog.close();
    dialog.remove();
    if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
    onClose?.(closeResult);
  };

  const finish = (result) => {
    if (closed) return;
    closed = true;
    closeResult = result;
    dialog.classList.add('is-closing');
    closeTimer = setTimeout(cleanUp, CLOSE_ANIMATION_MS);
  };

  // The browser may force-close a dialog (e.g. repeated Escape presses).
  dialog.addEventListener('close', () => {
    if (closed) return;
    closed = true;
    cleanUp();
  });

  /** Closes unless the user declines to discard unsaved changes. Resolves to whether it closed. */
  const requestClose = async () => {
    if (isDirty?.()) {
      const discard = await confirmDialog({
        title: 'Discard changes?',
        message: 'You have unsaved changes that will be lost.',
        confirmLabel: 'Discard',
      });
      if (!discard) return false;
    }
    finish();
    return true;
  };

  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    if (!closed) {
      requestClose();
      return;
    }
    // Escape pressed again while this dialog animates out: finish closing now
    // and pass the key on to the dialog underneath, if any.
    cleanUp();
    const below = [...document.querySelectorAll('dialog[open]')].pop();
    below?.dispatchEvent(new Event('cancel', { cancelable: true }));
  });

  dialog.addEventListener('click', (event) => {
    if (event.target.closest('[data-modal-close]')) requestClose();
  });

  // Close on backdrop click, but not when a text selection drag ends outside.
  let pressStartedOnBackdrop = false;
  dialog.addEventListener('pointerdown', (event) => {
    pressStartedOnBackdrop = event.target === dialog;
  });
  dialog.addEventListener('click', (event) => {
    if (closeOnBackdrop && pressStartedOnBackdrop && event.target === dialog) requestClose();
  });

  dialog.showModal();
  focusFirst(panel.querySelector('.modal__body'));
  if (!panel.contains(document.activeElement)) panel.querySelector('.modal__close').focus();

  return {
    dialog,
    panel,
    form: form ? panel : null,
    body: panel.querySelector('.modal__body'),
    footer: panel.querySelector('.modal__footer'),
    close: finish,
    requestClose,
  };
}

/**
 * Promise-based confirmation dialog.
 *
 * Resolves to `true`/`false`. When `checkbox` is given, resolves to
 * `{ checked }` on confirm and `false` on cancel.
 * When `requireText` is given, the user must type it before confirming.
 */
export function confirmDialog({
  title,
  message = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  requireText = '',
  checkbox = null,
}) {
  return new Promise((resolve) => {
    let result = false;
    const inputId = uid('confirm-input');
    const modal = openModal({
      title,
      size: 'sm',
      form: true,
      className: 'modal--confirm',
      body: html`
        ${message && html`<p class="confirm__message">${message}</p>`}
        ${checkbox && html`
          <label class="check-label confirm__checkbox">
            <input type="checkbox" class="checkbox" name="confirm-checkbox" ${checkbox.checked ? 'checked' : ''}>
            <span>${checkbox.label}</span>
          </label>`}
        ${requireText && html`
          <div class="field confirm__field">
            <label class="field__label" for="${inputId}">Type <strong>${requireText}</strong> to confirm</label>
            <input class="input" id="${inputId}" name="confirm-text" autocomplete="off" spellcheck="false">
          </div>`}
      `,
      footer: html`
        <button type="button" class="btn btn--secondary" data-modal-close>${cancelLabel}</button>
        <button type="submit" class="btn ${tone === 'danger' ? 'btn--danger' : 'btn--primary'}" data-confirm ${requireText ? 'disabled' : ''}>${confirmLabel}</button>
      `,
      onClose: () => resolve(result),
    });

    const confirmButton = modal.panel.querySelector('[data-confirm]');
    const textInput = modal.panel.querySelector('[name="confirm-text"]');
    textInput?.addEventListener('input', () => {
      confirmButton.disabled = textInput.value.trim() !== requireText;
    });
    if (!requireText) confirmButton.focus();

    modal.form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (requireText && textInput.value.trim() !== requireText) return;
      const box = modal.panel.querySelector('[name="confirm-checkbox"]');
      result = checkbox ? { checked: Boolean(box?.checked) } : true;
      modal.close();
    });
  });
}
