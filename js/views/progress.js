// Study progress: one card per module showing this week's lectures and
// workshops, with earlier weeks folded away and upcoming weeks hidden unless
// "Show all weeks" is on, so it never turns into a semester-long to-do list.

import { getState } from '../core/store.js';
import { todayISO } from '../lib/dates.js';
import { renderPreservingFocus } from '../lib/dom.js';
import { html } from '../lib/html.js';
import {
  bindProgressActions, renderProgressCard, setShowAllWeeks, showAllWeeks,
} from '../components/study-progress.js';
import { teachingWeekBadge } from '../components/week-badge.js';
import { openModuleForm } from '../forms/module-form.js';
import { getModules } from '../models/modules.js';
import { STUDY_STAGES, isTracked, planFor } from '../models/progress.js';
import { icon } from '../ui/icons.js';

let el = null;
let renderedDay = null;

function legend() {
  return html`
    <ol class="stage-legend" aria-label="Stages">
      ${STUDY_STAGES.map((stage, index) => html`
        <li style="--level: ${index + 1}" data-tooltip="${stage.label}\n${stage.hint}">
          <span class="stage-dot" aria-hidden="true"></span>${stage.label}<span class="sr-only">: ${stage.hint}</span>
        </li>`)}
    </ol>`;
}

function render() {
  if (!el) return;
  renderedDay = todayISO();
  const modules = getModules();
  const state = getState();
  const showAll = showAllWeeks();
  const tracked = modules.filter((module) => isTracked(planFor(module, state)));
  const untracked = modules.filter((module) => !tracked.includes(module));
  const noTerm = !state.terms.length;

  renderPreservingFocus(el, html`
    <div class="view-sticky">
      <header class="view-header">
        <div>
          <h1 class="view-header__title" tabindex="-1">Study Progress</h1>
          <p class="view-header__subtitle">Move each lecture and workshop along as you study it. Click a stage again to step back.</p>
        </div>
        ${tracked.length > 0 && html`
          <div class="view-header__actions">
            ${teachingWeekBadge([renderedDay])}
            <label class="check-label progress-show-all">
              <input type="checkbox" class="switch" data-action="show-all" ${showAll ? 'checked' : ''}>
              Show all weeks
            </label>
          </div>`}
      </header>
      ${tracked.length > 0 && legend()}
    </div>

    ${noTerm && tracked.length > 0 && html`
      <p class="progress-banner">${icon('info')}<span>Temporal doesn't know which week it is yet. Add your term dates in <a href="#/settings/terms">Settings → Term dates</a>.</span></p>`}

    ${modules.length === 0
      ? html`<div class="card"><div class="empty">
          <div class="empty__icon">${icon('chart')}</div>
          <p class="empty__title">No modules yet</p>
          <p class="empty__text">Add your modules and their classes, and their lectures and workshops will appear here week by week.</p>
          <div class="empty__actions"><button type="button" class="btn btn--primary" data-action="new-module">${icon('plus')}Add a module</button></div>
        </div></div>`
      : html`
        ${tracked.length > 0 && html`<div class="progress-grid">${tracked.map((module) => renderProgressCard(module, { showAll }))}</div>`}
        ${untracked.length > 0 && html`
          <section class="progress-untracked" aria-labelledby="progress-untracked-title">
            <h2 class="progress-label" id="progress-untracked-title">Not tracked</h2>
            <ul role="list">
              ${untracked.map((module) => html`
                <li>
                  <a href="#/modules/${module.id}"><span class="dot dot--square" style="--dot: ${module.colour}"></span>${module.name}</a>
                  <span class="muted-text">${planFor(module, state) ? 'Tracking turned off' : 'No weekly classes'}</span>
                  <button type="button" class="link-btn" data-progress-plan="${module.id}">Set up</button>
                </li>`)}
            </ul>
          </section>`}`}
  `.toString());
}

export default {
  title: 'Progress',

  mount(container) {
    el = document.createElement('div');
    el.className = 'view progress-view';
    container.append(el);
    bindProgressActions(el);
    el.addEventListener('change', (event) => {
      if (event.target.matches('[data-action="show-all"]')) {
        setShowAllWeeks(event.target.checked);
        render();
      }
    });
    el.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="new-module"]')) openModuleForm();
    });
    render();
  },

  render,

  // A new day can start a new teaching week.
  tick() {
    if (todayISO() !== renderedDay) render();
  },

  unmount() {
    el = null;
  },
};
