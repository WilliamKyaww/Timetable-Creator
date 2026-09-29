// A quick colour picker shown as a popover menu: palette swatches, a custom
// colour option, and any extra actions the caller wants to add.

import { COLOUR_PALETTE } from '../core/schema.js';
import { openMenu } from './menu.js';

function pickCustomColour(value, onSelect) {
  document.querySelectorAll('.colour-picker-proxy').forEach((el) => el.remove());
  const input = document.createElement('input');
  input.type = 'color';
  input.value = value || '#5b6cf0';
  input.className = 'sr-only colour-picker-proxy';
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(input);
  input.addEventListener('change', () => {
    onSelect(input.value);
    input.remove();
  });
  try {
    if (input.showPicker) input.showPicker();
    else input.click();
  } catch {
    input.click();
  }
}

/**
 * @param {HTMLElement} anchor
 * @param {{ value: string, title: string, onSelect: (colour: string) => void, extraItems?: object[] }} options
 */
export function openColourMenu(anchor, { value, title, onSelect, extraItems = [] }) {
  return openMenu(anchor, [
    { heading: title },
    { swatches: COLOUR_PALETTE, selected: value, label: 'Colours', onSelect },
    { label: 'Custom colour…', icon: 'palette', onSelect: () => pickCustomColour(value, onSelect) },
    ...extraItems,
  ], { label: title, align: 'start' });
}
