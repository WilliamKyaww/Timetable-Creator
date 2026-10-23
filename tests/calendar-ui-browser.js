import { createDefaultState, SCHEMA_VERSION } from '../js/core/schema.js';
import { getData, getState, undo, redo } from '../js/core/store.js';
import { simulateTime } from '../js/core/clock.js';
import { navigate } from '../js/core/router.js';
import { openTaskForm } from '../js/forms/task-form.js';
import { openEventForm } from '../js/forms/event-form.js';
import { createTask, getTask, updateTask, toggleTaskDone, deleteTask } from '../js/models/tasks.js';
import { getEvent, updateEvent } from '../js/models/events.js';
import calendarView from '../js/views/calendar.js';

const wait = () => new Promise((resolve) => setTimeout(resolve, 180));
function check(condition, message) { if (!condition) throw new Error(message); }
const setField = (form, name, value) => {
  const field = form.elements.namedItem(name);
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  field.dispatchEvent(new Event('change', { bubbles: true }));
};
async function go(path) {
  navigate(path);
  await wait();
  // The simulated fixture date must work even when the suite runs in a later
  // month/year: Calendar's cursor is initialised before app.js restores time.
  if (path === 'calendar') {
    calendarView.onKey({ key: 't' });
    await wait();
  }
}
async function submit(modal) {
  modal.form.requestSubmit();
  check(modal.dialog.classList.contains('is-closing'), 'Form validation prevented save');
  await wait();
}
const taskChips = (id) => document.querySelectorAll(`.month-item[data-open-task="${id}"], .allday-item[data-open-task="${id}"]`);
const eventBlocks = (id) => document.querySelectorAll(`[data-open-event="${id}"], [data-event-id="${id}"]`);
const closeDialogs = () => document.querySelectorAll('dialog').forEach((dialog) => { dialog.close(); dialog.remove(); });

export function seedLegacy() {
  const data = createDefaultState();
  data.version = 4;
  data.workspaces.profile_me.tasks.push({ id: 'legacy', title: 'Existing assignment', kind: 'assignment', dueDate: '2026-10-12' });
  data.workspaces.profile_me.events.push({
    id: 'legacy-class', title: 'Existing class', typeId: 'lecture', date: '2026-10-12',
    startTime: '10:00', endTime: '11:00', recurrence: { freq: 'none' },
  });
  localStorage.setItem('termwise:data', JSON.stringify(data));
  localStorage.setItem('termwise:ui', JSON.stringify({ 'calendar.show': ['deadlines', 'extracurricular', 'tasks'], 'calendar.mode': 'month' }));
  simulateTime(new Date(2026, 9, 12, 9));
}

export async function runFlows() {
  check(getData().version === SCHEMA_VERSION, 'Legacy data was not migrated');
  check(JSON.parse(localStorage.getItem('termwise:data')).version === SCHEMA_VERSION, 'Migration was not persisted');
  await go('calendar');
  check(taskChips('legacy').length === 1, 'Existing dated assignment should appear');
  check(!eventBlocks('legacy-class').length, 'Legacy class should remain excluded');
  check(document.querySelector('[data-source="class"]').getAttribute('aria-pressed') === 'true', 'New class filter should default on');

  let modal = openTaskForm({ defaults: { kind: 'assignment', dueDate: '2026-10-12' } });
  check(modal.form.elements.includeInCalendar.checked, 'New assignment must default on');
  setField(modal.form, 'title', 'UI assignment');
  setField(modal.form, 'dueTime', '14:00');
  await submit(modal);
  const assignment = getState().tasks.find((task) => task.title === 'UI assignment');
  check(taskChips(assignment.id).length === 1, 'New assignment deadline missing or duplicated');
  check(taskChips(assignment.id)[0].getAttribute('aria-label').includes('14:00'), 'Due time is missing');
  for (const mode of ['week', 'day', 'month']) {
    document.querySelector(`[data-mode="${mode}"]`).click(); await wait();
    check(taskChips(assignment.id).length === 1, `${mode}: deadline missing or duplicated`);
  }
  await go('tasks');
  document.querySelector(`[data-open-task="${assignment.id}"]`).click();
  modal = { form: document.querySelector('dialog[open] form'), dialog: document.querySelector('dialog[open]') };
  modal.form.elements.includeInCalendar.click();
  await submit(modal);
  check(getTask(assignment.id).includeInCalendar === false, 'Form failed to persist opt-out');
  await go('calendar');
  check(!taskChips(assignment.id).length, 'Opted-out assignment still appears');
  document.querySelector('[data-mode="day"]').click(); await wait();
  check(!document.querySelector(`[data-open-task="${assignment.id}"]`), 'Opted-out assignment remained in day summary');
  modal = openTaskForm({ task: getTask(assignment.id) });
  check(!modal.form.elements.includeInCalendar.checked, 'Edit reopened with incorrect preference');
  setField(modal.form, 'title', 'UI assignment renamed');
  await submit(modal);
  check(getTask(assignment.id).includeInCalendar === false, 'Title edit re-enabled assignment');
  undo(); check(getTask(assignment.id).includeInCalendar === false, 'Undo title reset preference');
  redo();

  const ordinary = createTask({ title: 'Conversion', dueDate: '2026-10-12' });
  modal = openTaskForm({ task: ordinary });
  modal.form.querySelector('[name="kind"][value="assignment"]').click();
  await submit(modal);
  check(getTask(ordinary.id).kind === 'assignment' && taskChips(ordinary.id).length === 1, 'Assignment conversion failed');
  updateTask(ordinary.id, { kind: 'task' }); await wait();
  check(!taskChips(ordinary.id)[0].classList.contains('allday-item--deadline'), 'Stale deadline after kind change');
  toggleTaskDone(ordinary.id); await wait();
  check(taskChips(ordinary.id).length === 1, 'Completion removed Calendar task');
  deleteTask(ordinary.id); await wait();
  check(!taskChips(ordinary.id).length, 'Deletion left a stale Calendar task');

  modal = openTaskForm({ defaults: { kind: 'assignment', title: 'Undated' } });
  check(modal.form.querySelector('[data-calendar-hint]').textContent.includes('Add a due date'), 'Missing-date explanation absent');
  await submit(modal);
  const undated = getState().tasks.find((task) => task.title === 'Undated');
  check(!taskChips(undated.id).length, 'Undated assignment produced a deadline');

  await go('timetable');
  modal = openEventForm({ defaults: { title: 'Included class', date: '2026-10-12', repeat: 'none' } });
  check(!modal.form.elements.includeInCalendar.checked, 'Class default changed');
  modal.form.elements.includeInCalendar.click();
  await submit(modal);
  const event = getState().events.find((event) => event.title === 'Included class');
  check(event.includeInCalendar === true, 'Event checkbox was not saved');
  await go('calendar');
  document.querySelector('[data-mode="month"]').click(); await wait();
  check(eventBlocks(event.id).length === 1, 'Included class missing or duplicated');
  document.querySelector(`[data-open-event="${event.id}"]`).click();
  document.querySelector('dialog[open] [data-action="edit"]').click();
  await wait();
  modal = { form: document.querySelector('dialog[open] form'), dialog: document.querySelector('dialog[open]') };
  check(modal.form.elements.includeInCalendar.checked, 'Event edit lost inclusion');
  modal.form.elements.includeInCalendar.click();
  await submit(modal);
  check(!eventBlocks(event.id).length, 'Excluded class still on Calendar');
  await go('timetable');
  check(document.querySelector('.timegrid'), 'Timetable stopped rendering');

  modal = openEventForm({ defaults: { title: 'Excluded personal event', category: 'personal', date: '2026-10-12' } });
  check(modal.form.elements.includeInCalendar.checked, 'Personal event default changed');
  setField(modal.form, 'typeId', 'lecture');
  check(!modal.form.elements.includeInCalendar.checked, 'Untouched default did not follow event type');
  setField(modal.form, 'typeId', 'startup');
  modal.form.elements.includeInCalendar.click();
  setField(modal.form, 'typeId', 'social');
  check(!modal.form.elements.includeInCalendar.checked, 'Event type change ignored explicit opt-out');
  await submit(modal);
  updateEvent('legacy-class', { includeInCalendar: true });
  await go('calendar');
  document.querySelector('[data-source="class"]').click(); await wait();
  check(!eventBlocks('legacy-class').length, 'Class filter failed');
  return 'UI creation, edit, kind changes, completion, deletion, all Calendar modes and opt-outs passed.';
}

export async function checkReload() {
  await go('calendar');
  const task = getState().tasks.find((task) => task.title === 'UI assignment renamed');
  check(task.includeInCalendar === false && !taskChips(task.id).length, 'Assignment opt-out failed after page reload');
  const event = getState().events.find((event) => event.title === 'Included class');
  check(event.includeInCalendar === false && !eventBlocks(event.id).length, 'Event opt-out failed after page reload');
  check(document.querySelector('[data-source="class"]').getAttribute('aria-pressed') === 'false', 'Class filter opt-out failed after reload');
  const modal = openTaskForm({ task });
  check(!modal.form.elements.includeInCalendar.checked, 'Reloaded edit form lost opt-out');
  setField(modal.form, 'description', 'Unrelated edit after reload');
  await submit(modal);
  check(getTask(task.id).includeInCalendar === false, 'Edit after reload ignored explicit opt-out');
  return 'Actual page reload preserved both record opt-outs and the category filter opt-out.';
}

export async function previewAssignment() {
  closeDialogs();
  await go('tasks');
  const task = getTask('legacy');
  const modal = openTaskForm({ task });
  modal.form.elements.includeInCalendar.focus();
  await wait();
  checkLayout();
}

export async function previewEvent() {
  closeDialogs();
  await go('timetable');
  const modal = openEventForm({ event: getEvent('legacy-class') });
  modal.form.elements.includeInCalendar.focus();
  await wait();
  checkLayout();
}

export function checkLayout() {
  const form = document.querySelector('dialog[open] form');
  const input = form.elements.includeInCalendar;
  check(input.labels[0].textContent.trim() === 'Add to Calendar', 'Checkbox accessible label missing');
  check(document.getElementById(input.getAttribute('aria-describedby')), 'Checkbox hint is not linked');
  const bounds = input.labels[0].getBoundingClientRect();
  check(bounds.width > 0 && bounds.left >= 0 && bounds.right <= innerWidth, 'Checkbox label overflows viewport');
  check(form.scrollWidth <= form.clientWidth + 1, 'Form has horizontal overflow');
  return 'Desktop and mobile form labels, hints and horizontal overflow checks passed.';
}

export async function previewCalendar() {
  closeDialogs();
  await go('calendar');
  document.querySelector('[data-source="class"]').click();
  document.querySelector('[data-mode="month"]').click();
  await wait();
}

export async function checkNavigation() {
  document.querySelector('[data-action="next"]').click(); await wait();
  document.querySelector('[data-action="prev"]').click(); await wait();
  check(document.querySelector('.month'), 'Month navigation failed');
  for (const path of ['dashboard', 'planner', 'modules', 'progress', 'notes', 'settings', 'tasks', 'timetable', 'calendar']) {
    await go(path);
    check(document.querySelector('#main h1'), `${path}: page failed to render`);
  }
  return 'Calendar period navigation and all nine existing page routes rendered successfully.';
}
