import { html } from '../lib/html.js';
import { createModule, nextModuleColour, updateModule } from '../models/modules.js';
import {
  applyErrors, bindColourPicker, colourPicker, readRadio, submitOnModEnter, trackDirty,
} from '../ui/forms.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

export function openModuleForm({ module = null, onSaved } = {}) {
  const isEdit = Boolean(module);
  const source = module || { name: '', code: '', lecturer: '', colour: nextModuleColour(), description: '' };

  const modal = openModal({
    title: isEdit ? 'Edit module' : 'New module',
    subtitle: isEdit ? '' : 'Modules group your classes, tasks, deadlines and notes.',
    form: true,
    closeOnBackdrop: false,
    body: html`
      <div class="stack">
        <div class="form-grid">
          <div class="field span-full">
            <label class="field__label" for="mf-name">Module name</label>
            <input class="input" id="mf-name" name="name" value="${source.name}" placeholder="e.g. Cloud Computing" autocomplete="off" autofocus>
            <p class="field__error" data-error-for="name"></p>
          </div>
          <div class="field">
            <label class="field__label" for="mf-code">Module code <span class="optional">(optional)</span></label>
            <input class="input" id="mf-code" name="code" value="${source.code}" placeholder="e.g. CS2520" autocomplete="off">
          </div>
          <div class="field">
            <label class="field__label" for="mf-lecturer">Lecturer <span class="optional">(optional)</span></label>
            <input class="input" id="mf-lecturer" name="lecturer" value="${source.lecturer}" placeholder="e.g. Dr Example" autocomplete="off">
          </div>
        </div>
        <div class="field">
          <span class="field__label">Colour</span>
          ${colourPicker({ name: 'colour', value: source.colour })}
        </div>
        <div class="field">
          <label class="field__label" for="mf-description">Description <span class="optional">(optional)</span></label>
          <textarea class="textarea" id="mf-description" name="description" rows="3" placeholder="Assessment breakdown, useful links…">${source.description}</textarea>
        </div>
      </div>`,
    footer: html`
      <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
      <button type="submit" class="btn btn--primary">${isEdit ? 'Save changes' : 'Create module'}</button>`,
    isDirty: () => dirty.isDirty(),
  });

  const { form } = modal;
  const dirty = trackDirty(form);
  bindColourPicker(form);
  submitOnModEnter(form);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = (fieldName) => form.elements.namedItem(fieldName).value;
    const name = value('name').trim();
    if (!applyErrors(form, name ? {} : { name: 'Give the module a name.' })) return;
    const payload = {
      name,
      code: value('code').trim(),
      lecturer: value('lecturer').trim(),
      colour: readRadio(form, 'colour') || source.colour,
      description: value('description'),
    };
    const saved = isEdit ? updateModule(module.id, payload) : createModule(payload);
    toast(isEdit ? 'Module updated' : `Module “${saved.name}” created`);
    dirty.reset();
    modal.close();
    onSaved?.(saved);
  });

  return modal;
}
