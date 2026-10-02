// Dialog for a module's teaching plan: which teaching weeks it runs, and how
// many lectures and workshops there are each week.

import { MAX_LECTURES_PER_WEEK, MAX_WORKSHOPS_PER_WEEK } from '../core/schema.js';
import { html } from '../lib/html.js';
import { pluralise } from '../lib/utils.js';
import { formatWeekList, parseWeekList } from '../lib/weeks.js';
import { getModule } from '../models/modules.js';
import {
  planFor, planTerm, savePlan, sessionSlots, suggestedPlan,
} from '../models/progress.js';
import { getTerms } from '../models/terms.js';
import {
  applyErrors, options, submitOnModEnter, trackDirty,
} from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

const countOptions = (max) => Array.from({ length: max + 1 }, (_, index) => index);

function weeksHint(weeks, suggestion) {
  const count = weeks.length ? `${pluralise(weeks.length, 'week')}.` : 'Week numbers as your university writes them.';
  const timetable = suggestion && formatWeekList(suggestion.weeks) !== formatWeekList(weeks)
    ? ` Your timetable has ${formatWeekList(suggestion.weeks, { display: true })}.`
    : '';
  return `${count} Leave out reading week.${timetable}`;
}

function previewText(lectures, workshops) {
  const slots = sessionSlots({ lectures, workshops });
  return slots.length ? `Each week: ${slots.map((slot) => slot.label).join(' · ')}` : 'This module won’t be tracked.';
}

export function openPlanForm(moduleId) {
  const module = getModule(moduleId);
  if (!module) return null;
  const suggestion = suggestedPlan(moduleId);
  const plan = planFor(module) || { termId: null, weeks: [], lectures: 2, workshops: 1 };
  const terms = getTerms();
  const termId = planTerm(plan)?.id || '';

  const modal = openModal({
    title: `${module.name}: lectures & workshops`,
    subtitle: plan.suggested
      ? 'Suggested from your timetable. Change anything that doesn’t match.'
      : 'Used to list your lectures and workshops week by week.',
    form: true,
    closeOnBackdrop: false,
    body: html`
      <div class="stack">
        ${terms.length > 1 && html`
          <div class="field">
            <label class="field__label" for="pf-term">Term</label>
            <select class="select" id="pf-term" name="termId">${options(terms, termId, { labelKey: 'name' })}</select>
          </div>`}
        <div class="field">
          <label class="field__label" for="pf-weeks">Teaching weeks</label>
          <input class="input" id="pf-weeks" name="weeks" value="${formatWeekList(plan.weeks)}" placeholder="e.g. 1-6, 8-11" autocomplete="off" autofocus>
          <p class="field__hint" data-weeks-hint>${weeksHint(plan.weeks, suggestion)}</p>
          <p class="field__error" data-error-for="weeks"></p>
        </div>
        <div class="form-grid">
          <div class="field">
            <label class="field__label" for="pf-lectures">Lectures per week</label>
            <select class="select" id="pf-lectures" name="lectures">${options(countOptions(MAX_LECTURES_PER_WEEK), plan.lectures)}</select>
            <p class="field__hint">Count each hour, so a 2-hour lecture is Lecture 1 and Lecture 2.</p>
          </div>
          <div class="field">
            <label class="field__label" for="pf-workshops">Workshops per week</label>
            <select class="select" id="pf-workshops" name="workshops">${options(countOptions(MAX_WORKSHOPS_PER_WEEK), plan.workshops)}</select>
            <p class="field__hint">Workshops, labs, practicals or tutorials.</p>
          </div>
        </div>
        <p class="plan-preview" data-preview>${previewText(plan.lectures, plan.workshops)}</p>
      </div>`,
    footer: html`
      ${module.teaching && suggestion && html`
        <div class="modal__footer-start">
          <button type="button" class="btn btn--ghost" data-action="use-suggestion">${icon('undo')}Use timetable suggestion</button>
        </div>`}
      <button type="button" class="btn btn--secondary" data-modal-close>Cancel</button>
      <button type="submit" class="btn btn--primary">Save</button>`,
    isDirty: () => dirty.isDirty(),
  });

  const { form } = modal;
  const dirty = trackDirty(form);
  submitOnModEnter(form);
  const value = (name) => form.elements.namedItem(name)?.value ?? '';

  form.addEventListener('input', () => {
    const lectures = Number(value('lectures'));
    const workshops = Number(value('workshops'));
    form.querySelector('[data-preview]').textContent = previewText(lectures, workshops);
    const { weeks, error } = parseWeekList(value('weeks'));
    if (!error) form.querySelector('[data-weeks-hint]').textContent = weeksHint(weeks, suggestion);
  });

  form.querySelector('[data-action="use-suggestion"]')?.addEventListener('click', () => {
    savePlan(moduleId, null);
    toast(`${module.name} now follows your timetable`);
    dirty.reset();
    modal.close();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const lectures = Number(value('lectures'));
    const workshops = Number(value('workshops'));
    const { weeks, error } = parseWeekList(value('weeks'));
    const errors = {};
    if (error) errors.weeks = error;
    else if (!weeks.length && lectures + workshops > 0) errors.weeks = 'Add the weeks this module is taught, e.g. 1-11.';
    if (!applyErrors(form, errors)) return;
    savePlan(moduleId, { termId: value('termId') || termId || null, weeks, lectures, workshops });
    toast(lectures + workshops > 0 ? `${module.name} plan saved` : `Stopped tracking ${module.name}`);
    dirty.reset();
    modal.close();
  });

  return modal;
}
