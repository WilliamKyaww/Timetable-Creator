// Shared form building blocks: select options, colour picker, tag input,
// inline validation and dirty-state tracking.

import { COLOUR_PALETTE } from '../core/schema.js';
import { html } from '../lib/html.js';
import { parseTags, uid } from '../lib/utils.js';
import { icon } from './icons.js';

export function options(list, selected, { valueKey = 'id', labelKey = 'label' } = {}) {
  return list.map((item) => {
    const value = typeof item === 'object' ? item[valueKey] : item;
    const label = typeof item === 'object' ? item[labelKey] : item;
    return html`<option value="${value}" ${String(value) === String(selected ?? '') ? 'selected' : ''}>${label}</option>`;
  });
}

/** Colour swatch radio group. An empty value means "automatic". */
export function colourPicker({ name, value, allowAuto = false, autoLabel = 'Automatic colour', label = 'Colour' }) {
  const isCustom = value && !COLOUR_PALETTE.some((colour) => colour.value === value);
  return html`
    <div class="swatches" role="radiogroup" aria-label="${label}">
      ${allowAuto && html`
        <label class="swatch swatch--auto" title="${autoLabel}">
          <input type="radio" name="${name}" value="" ${!value ? 'checked' : ''} aria-label="${autoLabel}">A
        </label>`}
      ${COLOUR_PALETTE.map((colour) => html`
        <label class="swatch" style="--swatch: ${colour.value}" title="${colour.name}">
          <input type="radio" name="${name}" value="${colour.value}" ${colour.value === value ? 'checked' : ''} aria-label="${colour.name}">
        </label>`)}
      <label class="swatch swatch--custom" title="Custom colour" style="--swatch: ${isCustom ? value : '#888888'}">
        <input type="radio" name="${name}" value="${isCustom ? value : '#888888'}" ${isCustom ? 'checked' : ''} aria-label="Custom colour" data-custom-radio>
      </label>
      <input type="color" class="sr-only" data-custom-colour value="${isCustom ? value : '#888888'}" tabindex="-1" aria-hidden="true">
    </div>`;
}

/** Wires the custom-colour swatch to the native colour picker. */
export function bindColourPicker(root) {
  const radio = root.querySelector('[data-custom-radio]');
  const picker = root.querySelector('[data-custom-colour]');
  if (!radio || !picker) return;
  const openPicker = () => {
    try {
      if (picker.showPicker) picker.showPicker();
      else picker.click();
    } catch {
      picker.click();
    }
  };
  // Mouse clicks open the picker; arrowing through the radio group does not.
  radio.addEventListener('click', (event) => event.detail > 0 && openPicker());
  radio.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      openPicker();
    }
  });
  picker.addEventListener('input', () => {
    radio.value = picker.value;
    radio.checked = true;
    radio.closest('.swatch').style.setProperty('--swatch', picker.value);
    radio.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

export function readRadio(form, name) {
  return form.querySelector(`input[name="${name}"]:checked`)?.value ?? '';
}

/** Chip-style tag editor. Returns `getTags()` which includes any half-typed tag. */
export function mountTagInput(container, { tags = [], suggestions = [], label = 'Tags', onChange = () => {} } = {}) {
  let current = parseTags(tags);
  const listId = uid('tags');

  const render = () => {
    container.innerHTML = html`
      <div class="tag-input" data-tag-root>
        ${current.map((tag) => html`
          <span class="tag-input__chip">#${tag}
            <button type="button" data-remove-tag="${tag}" aria-label="Remove tag ${tag}">${icon('x')}</button>
          </span>`)}
        <input class="tag-input__field" list="${listId}" placeholder="${current.length ? '' : 'Add tags…'}" aria-label="${label}" data-tag-field>
        <datalist id="${listId}">${suggestions.filter((tag) => !current.includes(tag)).map((tag) => html`<option value="${tag}">`)}</datalist>
      </div>`;
  };

  const field = () => container.querySelector('[data-tag-field]');

  const commit = (text) => {
    const added = parseTags(text).filter((tag) => !current.includes(tag));
    if (!added.length) return false;
    current = [...current, ...added];
    render();
    onChange(current);
    return true;
  };

  container.addEventListener('keydown', (event) => {
    if (!event.target.matches('[data-tag-field]')) return;
    const input = event.target;
    if ((event.key === 'Enter' || event.key === ',') && input.value.trim()) {
      event.preventDefault();
      commit(input.value);
      field().focus();
    } else if (event.key === 'Backspace' && !input.value && current.length) {
      current = current.slice(0, -1);
      render();
      onChange(current);
      field().focus();
    }
  });

  container.addEventListener('focusout', (event) => {
    if (event.target.matches('[data-tag-field]') && event.target.value.trim()) commit(event.target.value);
  });

  container.addEventListener('click', (event) => {
    const remove = event.target.closest('[data-remove-tag]');
    if (remove) {
      current = current.filter((tag) => tag !== remove.dataset.removeTag);
      render();
      onChange(current);
      field().focus();
    } else if (event.target.closest('[data-tag-root]') && !event.target.closest('input')) {
      field().focus();
    }
  });

  render();
  return {
    getTags: () => [...new Set([...current, ...parseTags(field()?.value || '')])],
  };
}

/** Shows an inline error for a field. Expects a sibling `[data-error-for="name"]`. */
export function setFieldError(form, name, message) {
  const control = form.querySelector(`[name="${name}"]`);
  const slot = form.querySelector(`[data-error-for="${name}"]`);
  if (control) control.setAttribute('aria-invalid', message ? 'true' : 'false');
  if (slot) slot.textContent = message || '';
  if (control && slot) {
    if (!slot.id) slot.id = uid('err');
    if (message) control.setAttribute('aria-describedby', slot.id);
    else control.removeAttribute('aria-describedby');
  }
}

export function clearFieldErrors(form) {
  form.querySelectorAll('[aria-invalid="true"]').forEach((el) => el.setAttribute('aria-invalid', 'false'));
  form.querySelectorAll('[data-error-for]').forEach((el) => { el.textContent = ''; });
}

/** Applies `{ fieldName: message }` errors; focuses the first. Returns true when valid. */
export function applyErrors(form, errors) {
  clearFieldErrors(form);
  const names = Object.keys(errors);
  names.forEach((name) => setFieldError(form, name, errors[name]));
  if (names.length) form.querySelector(`[name="${names[0]}"]`)?.focus();
  return names.length === 0;
}

/** Tracks whether a form has been edited since opening. */
export function trackDirty(form) {
  let dirty = false;
  const mark = () => { dirty = true; };
  form.addEventListener('input', mark);
  form.addEventListener('change', mark);
  return {
    isDirty: () => dirty,
    reset: () => { dirty = false; },
    markDirty: mark,
  };
}

/** Saves the form on Ctrl/Cmd+Enter. */
export function submitOnModEnter(form) {
  form.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
}
