// A module's study-progress card: this week's lectures and workshops with a
// stage ladder each (Attended → Confident), earlier weeks folded away, and
// upcoming weeks only when "Show all weeks" is on. Used on the Progress page
// and on each module's page.

import { refreshView } from '../core/router.js';
import { getState } from '../core/store.js';
import { getPref, setPref } from '../core/ui-prefs.js';
import { addDays, formatDate } from '../lib/dates.js';
import { html } from '../lib/html.js';
import { pluralise } from '../lib/utils.js';
import { formatWeekList } from '../lib/weeks.js';
import { openPlanForm } from '../forms/plan-form.js';
import {
  SKIPPED_STAGE, STUDY_STAGES, moduleProgress, nextStageOnClick, setSessionStage, stageInfo, stageRank,
} from '../models/progress.js';
import { icon } from '../ui/icons.js';
import { openMenu } from '../ui/menu.js';

const SHOW_ALL_PREF = 'progress.showAllWeeks';

// Which earlier-week groups and single weeks are expanded, e.g. 'mod_1:earlier', 'mod_1:3'.
const expanded = new Set();

export function showAllWeeks() {
  return getPref(SHOW_ALL_PREF, false);
}

export function setShowAllWeeks(value) {
  setPref(SHOW_ALL_PREF, Boolean(value));
}

function weekDates(start) {
  if (!start) return '';
  const short = (iso) => formatDate(iso, { day: 'numeric', month: 'short' });
  return `${short(start)} – ${short(addDays(start, 6))}`;
}

function describePlan(plan) {
  const parts = [];
  if (plan.lectures) parts.push(pluralise(plan.lectures, 'lecture'));
  if (plan.workshops) parts.push(pluralise(plan.workshops, 'workshop'));
  return `${parts.join(' + ')} a week`;
}

/** The ladder of stages for one session. Each stage is a radio, so arrow keys move along it. */
function stageLadder(moduleId, session) {
  const rank = stageRank(session.stage);
  const name = `stage-${moduleId}-${session.key}`;
  return html`
    <div class="stage-ladder" role="radiogroup" aria-label="${session.label}, week ${session.week}">
      ${STUDY_STAGES.map((stage, index) => html`
        <label class="stage-ladder__step ${index <= rank ? 'is-reached' : ''} ${index === rank ? 'is-current' : ''}"
          style="--level: ${index + 1}" data-tooltip="${stage.label}\n${stage.hint}">
          <input type="radio" name="${name}" id="${name}-${stage.id}" value="${stage.id}" ${index === rank ? 'checked' : ''}
            data-progress-stage data-module="${moduleId}" data-key="${session.key}">
          <span>${stage.label}</span>
        </label>`)}
    </div>`;
}

function sessionRow(moduleId, session) {
  const skipped = session.stage === SKIPPED_STAGE;
  const stage = stageInfo(session.stage);
  return html`
    <li class="session-row ${skipped ? 'is-skipped' : ''}">
      <span class="session-row__label">
        <span class="session-row__name">${session.label}</span>
        <span class="session-row__stage">${skipped ? "Didn't run" : stage?.label || 'Not started'}</span>
      </span>
      ${stageLadder(moduleId, session)}
      <button type="button" class="icon-btn icon-btn--xs session-row__menu" data-progress-menu data-module="${moduleId}" data-key="${session.key}"
        id="progress-menu-${moduleId}-${session.key}" aria-label="More options for ${session.label}, week ${session.week}">${icon('more')}</button>
    </li>`;
}

/** One small dot per session, filled further the further along it is. */
function stageDots(sessions) {
  const summary = sessions.map((session) => `${session.label}: ${session.stage === SKIPPED_STAGE ? "didn't run" : (stageInfo(session.stage)?.label.toLowerCase() || 'not started')}`).join(', ');
  return html`
    <span class="stage-dots" aria-hidden="true">
      ${sessions.map((session) => {
        const state = session.stage === SKIPPED_STAGE ? 'is-skipped' : !session.stage && 'is-empty';
        return html`<span class="stage-dot ${state}" style="--level: ${stageRank(session.stage) + 1}"></span>`;
      })}
    </span>
    <span class="sr-only">${summary}</span>`;
}

/** A collapsed week: its number, dates and dots; expands to the full session rows. */
function weekRow(moduleId, week) {
  const key = `${moduleId}:${week.week}`;
  const open = expanded.has(key);
  const missed = week.status === 'past' && week.sessions.some((session) => !session.stage);
  return html`
    <li class="progress-week progress-week--${week.status} ${open ? 'is-open' : ''}">
      <button type="button" class="progress-week__toggle" aria-expanded="${String(open)}" data-progress-toggle="${key}" data-focus-key="toggle-${key}">
        ${icon('chevron-right')}
        <span class="progress-week__name">Week ${week.week}</span>
        <span class="progress-week__dates">${weekDates(week.start)}</span>
        ${stageDots(week.sessions)}
        ${missed && html`<span class="badge badge--warning">Catch up</span>`}
      </button>
      ${open && html`<ul role="list" class="session-rows">${week.sessions.map((session) => sessionRow(moduleId, session))}</ul>`}
    </li>`;
}

/** A stacked bar of how many sessions so far sit at each stage. */
function summaryBar({ total, notStarted, stageCounts }) {
  if (!total) return '';
  const parts = STUDY_STAGES.map((stage, index) => [stageCounts[index], `${stageCounts[index]} ${stage.label.toLowerCase()}`, index + 1])
    .filter(([count]) => count > 0);
  const label = [...parts.map(([, text]) => text), notStarted ? `${notStarted} not started` : ''].filter(Boolean).join(', ');
  return html`
    <div class="stage-bar" role="img" aria-label="${pluralise(total, 'session')} so far: ${label}">
      ${[...parts].reverse().map(([count, , level]) => html`<span class="stage-bar__part" style="--level: ${level}; --share: ${count / total}"></span>`)}
    </div>`;
}

function summaryText(progress) {
  const { summary, weeks } = progress;
  const started = weeks.filter((week) => week.status === 'past' || week.status === 'current').length;
  const hasPast = weeks.some((week) => week.status === 'past');
  return html`
    <p class="progress-card__summary-text">
      <span>${started} of ${pluralise(weeks.length, 'week')}</span>
      ${summary.total > 0 && html`<span>${pluralise(summary.total, 'session')} so far</span>`}
      ${summary.catchUp > 0 && html`<span class="progress-card__catch-up">${summary.catchUp} to catch up</span>`}
      ${hasPast && summary.catchUp === 0 && html`<span class="progress-card__caught-up">${icon('check')}All caught up</span>`}
    </p>`;
}

function renderWeeks(progress, showAll) {
  const { module, weeks, currentWeek, term } = progress;
  const current = weeks.find((week) => week.status === 'current');
  const past = weeks.filter((week) => week.status === 'past').reverse();
  const future = weeks.filter((week) => week.status === 'future');
  const unknown = weeks.filter((week) => week.status === 'unknown');

  if (unknown.length) {
    return html`
      <p class="progress-card__note">${icon('info')}<span>Add your <a href="#/settings/terms">term dates</a> so Temporal knows which week you're in.</span></p>
      <ul role="list" class="progress-weeks">${unknown.map((week) => weekRow(module.id, week))}</ul>`;
  }

  const groupKey = `${module.id}:earlier`;
  const groupOpen = showAll || expanded.has(groupKey);
  const catchUp = past.filter((week) => week.sessions.some((session) => !session.stage)).length;
  let now;
  if (current) {
    now = html`
      <div class="progress-current">
        <h3 class="progress-label">This week <span>· Week ${current.week} · ${weekDates(current.start)}</span></h3>
        <ul role="list" class="session-rows">${current.sessions.map((session) => sessionRow(module.id, session))}</ul>
      </div>`;
  } else if (currentWeek === 0) {
    now = html`<p class="progress-card__note">${icon('calendar')}<span>Starts in Week ${weeks[0].week} · ${weekDates(weeks[0].start)}</span></p>`;
  } else if (future.length) {
    now = html`<p class="progress-card__note">${icon('calendar')}<span>No ${module.name} classes in ${term.name} Week ${currentWeek}. Next: Week ${future[0].week}, ${weekDates(future[0].start)}.</span></p>`;
  } else {
    now = html`<p class="progress-card__note">${icon('check-circle')}<span>All ${pluralise(weeks.length, 'week')} of teaching are done.</span></p>`;
  }

  return html`
    ${now}
    ${past.length > 0 && html`
      <div class="progress-group">
        ${showAll
          ? html`<h3 class="progress-label">Earlier weeks</h3>`
          : html`
            <button type="button" class="progress-group__toggle" aria-expanded="${String(groupOpen)}" data-progress-toggle="${groupKey}" data-focus-key="toggle-${groupKey}">
              ${icon('chevron-right')}Earlier weeks <span class="progress-group__count">${past.length}</span>
              ${catchUp > 0 && html`<span class="badge badge--warning">${pluralise(catchUp, 'week')} to catch up</span>`}
            </button>`}
        ${groupOpen && html`<ul role="list" class="progress-weeks">${past.map((week) => weekRow(module.id, week))}</ul>`}
      </div>`}
    ${showAll && future.length > 0 && html`
      <div class="progress-group progress-group--future">
        <h3 class="progress-label">Coming up</h3>
        <ul role="list" class="progress-weeks">${future.map((week) => weekRow(module.id, week))}</ul>
      </div>`}`;
}

/**
 * The card for one module. `variant` is 'page' on the Progress page (titled
 * with the module, linking to it) or 'module' on the module's own page.
 */
export function renderProgressCard(module, { variant = 'page', showAll = showAllWeeks() } = {}) {
  const progress = moduleProgress(module);
  const title = variant === 'page'
    ? html`
      <h2 class="progress-card__title">
        <a href="#/modules/${module.id}"><span class="dot dot--square" style="--dot: ${module.colour}"></span>${module.name}</a>
        ${module.code && html`<span class="progress-card__code">${module.code}</span>`}
      </h2>`
    : html`<h2 class="card__title">${icon('chart')}Study progress</h2>`;

  if (!progress.tracked) {
    return html`
      <section class="card progress-card is-untracked" style="--mod: ${module.colour}">
        <div class="progress-card__header">${title}</div>
        <div class="card__body">
          <p class="muted-text">${progress.plan ? 'Not tracking lectures or workshops for this module.' : 'No weekly classes in the timetable to track yet.'}</p>
          <button type="button" class="btn btn--sm btn--secondary progress-card__setup" data-progress-plan="${module.id}">${icon('plus')}Set up tracking</button>
        </div>
      </section>`;
  }

  const { plan, weeks } = progress;
  const hiddenFuture = weeks.filter((week) => week.status === 'future').length;
  return html`
    <section class="card progress-card" style="--mod: ${module.colour}" aria-label="${module.name} study progress">
      <div class="progress-card__header">
        ${title}
        <button type="button" class="btn btn--sm btn--ghost" data-progress-plan="${module.id}" title="Weeks, lectures and workshops">${icon('sliders')}Plan</button>
      </div>
      <div class="card__body">
        <div class="progress-card__summary">
          <p class="progress-card__plan">${describePlan(plan)} · weeks ${formatWeekList(plan.weeks, { display: true })}
            ${plan.suggested && html`<span class="progress-card__suggested">from your timetable · <button type="button" class="link-btn" data-progress-plan="${module.id}">adjust</button></span>`}</p>
          ${summaryBar(progress.summary)}
          ${summaryText(progress)}
        </div>
        ${renderWeeks(progress, showAll)}
        ${variant === 'module' && hiddenFuture > 0 && html`
          <button type="button" class="link-btn progress-card__more" data-progress-show-all="${String(!showAll)}">
            ${showAll ? 'Hide upcoming weeks' : `Show all ${weeks.length} weeks`}
          </button>`}
      </div>
    </section>`;
}

function openSessionMenu(anchor) {
  const { module: moduleId, key } = anchor.dataset;
  const stage = getState().progress[moduleId]?.[key] || null;
  const items = [];
  if (stage === SKIPPED_STAGE) {
    items.push({ label: 'It ran after all', icon: 'undo', onSelect: () => setSessionStage(moduleId, key, null) });
  } else {
    items.push({ label: "Didn't run (cancelled)", icon: 'skip', onSelect: () => setSessionStage(moduleId, key, SKIPPED_STAGE) });
  }
  if (stage && stage !== SKIPPED_STAGE) {
    items.push({ label: 'Clear progress', icon: 'x', onSelect: () => setSessionStage(moduleId, key, null) });
  }
  openMenu(anchor, items, { label: 'Session options' });
}

/** Wires up the cards inside `root`. Safe to call once per view mount. */
export function bindProgressActions(root) {
  // Clicking the stage a session is already at steps it back one stage.
  // (A changed selection arrives as a `change` event instead.)
  root.addEventListener('click', (event) => {
    const radio = event.target.closest('input[data-progress-stage]');
    if (radio) {
      const { module: moduleId, key } = radio.dataset;
      const current = getState().progress[moduleId]?.[key] || null;
      if (current === radio.value) setSessionStage(moduleId, key, nextStageOnClick(current, radio.value));
      return;
    }
    const toggle = event.target.closest('[data-progress-toggle]');
    if (toggle) {
      const key = toggle.dataset.progressToggle;
      if (expanded.has(key)) expanded.delete(key);
      else expanded.add(key);
      refreshView();
      return;
    }
    const menu = event.target.closest('[data-progress-menu]');
    if (menu) {
      openSessionMenu(menu);
      return;
    }
    const plan = event.target.closest('[data-progress-plan]');
    if (plan) {
      openPlanForm(plan.dataset.progressPlan);
      return;
    }
    const showAll = event.target.closest('[data-progress-show-all]');
    if (showAll) {
      setShowAllWeeks(showAll.dataset.progressShowAll === 'true');
      refreshView();
    }
  });

  root.addEventListener('change', (event) => {
    const radio = event.target.closest('input[data-progress-stage]');
    if (radio?.checked) setSessionStage(radio.dataset.module, radio.dataset.key, radio.value);
  });
}
