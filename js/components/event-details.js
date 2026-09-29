import { fmtTimeRange } from '../core/format.js';
import { navigate } from '../core/router.js';
import { formatDate, formatDuration, timeToMinutes } from '../lib/dates.js';
import { html } from '../lib/html.js';
import {
  deleteEvent, describeSchedule, duplicateEvent, eventColour, eventGroup, getEvent, getEventType, groupInfo, isRecurring,
  skipOccurrence, restoreEvent,
} from '../models/events.js';
import { getModule, moduleLabel } from '../models/modules.js';
import { describeWeeks } from '../models/terms.js';
import { createNote, noteExcerpt, notesLinkedTo } from '../models/notes.js';
import { openEventForm } from '../forms/event-form.js';
import { icon } from '../ui/icons.js';
import { openMenu } from '../ui/menu.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { toast, undoToast } from '../ui/toast.js';

function detailsBody(event, date) {
  const type = getEventType(event.typeId);
  const module = getModule(event.moduleId);
  const colour = eventColour(event);
  const duration = timeToMinutes(event.endTime) - timeToMinutes(event.startTime);
  const notes = notesLinkedTo({ eventId: event.id });
  const when = date
    ? formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })
    : describeSchedule(event);

  return html`
    <div class="event-details" style="--ev: ${colour}">
      <div class="event-details__badges">
        <span class="badge badge--tinted" style="--tint: ${type.colour}">${type.name}</span>
        <span class="badge">${icon(groupInfo(eventGroup(event)).icon)}${groupInfo(eventGroup(event)).label}</span>
        ${isRecurring(event) && html`<span class="badge">${icon('repeat')}Weekly</span>`}
      </div>
      <div class="detail-list">
        <div class="detail">${icon('clock')}<div>
          <strong>${when}</strong>
          <span class="detail__label">${fmtTimeRange(event.startTime, event.endTime)} · ${formatDuration(duration)}</span>
        </div></div>
        ${isRecurring(event) && html`<div class="detail">${icon('repeat')}<div>
          ${describeSchedule(event)}
          ${describeWeeks(event.recurrence) && html`<span class="detail__label">${describeWeeks(event.recurrence)}</span>`}
          ${event.recurrence.exceptions.length > 0 && html`<span class="detail__label">${event.recurrence.exceptions.length} skipped ${event.recurrence.exceptions.length === 1 ? 'week' : 'weeks'}</span>`}
        </div></div>`}
        ${module && html`<div class="detail">${icon('modules')}<div>
          <button type="button" class="link-btn" data-action="open-module">${moduleLabel(module)}</button>
        </div></div>`}
        ${event.location && html`<div class="detail">${icon('map-pin')}<div>${event.location}</div></div>`}
        ${event.lecturer && html`<div class="detail">${icon('user')}<div>${event.lecturer}</div></div>`}
        ${event.notes && html`<div class="detail">${icon('sticky')}<div class="detail__notes">${event.notes}</div></div>`}
      </div>
      <section class="event-details__notes">
        <div class="task-form__section-header">
          <h3 class="field__label">Notes</h3>
          <button type="button" class="btn btn--sm btn--ghost" data-action="new-note">${icon('plus')}New note</button>
        </div>
        ${notes.length
          ? html`<ul role="list" class="linked-notes">${notes.map((note) => html`
              <li><button type="button" class="linked-note" data-open-note="${note.id}">
                ${icon('notes')}<span><strong>${note.title}</strong><small>${noteExcerpt(note, 80) || 'Empty note'}</small></span>
              </button></li>`)}</ul>`
          : html`<p class="muted-text">No notes for this event yet.</p>`}
      </section>
    </div>`;
}

/**
 * Shows an event's details. `date` identifies the clicked occurrence of a
 * recurring event, enabling "skip this week".
 */
export function openEventDetails(eventId, { date = null } = {}) {
  const event = getEvent(eventId);
  if (!event) {
    toast('That event no longer exists', { type: 'error' });
    return null;
  }

  const modal = openModal({
    title: event.title,
    size: 'md',
    className: 'modal--event',
    body: detailsBody(event, date),
    footer: html`
      <div class="modal__footer-start">
        <button type="button" class="btn btn--danger-ghost" data-action="delete">${icon('trash')}Delete</button>
      </div>
      <button type="button" class="btn btn--secondary" data-action="duplicate">${icon('copy')}Duplicate</button>
      <button type="button" class="btn btn--primary" data-action="edit">${icon('edit')}Edit</button>`,
  });

  const removeSeries = async () => {
    const confirmed = await confirmDialog({
      title: isRecurring(event) ? 'Delete all occurrences?' : 'Delete event?',
      message: isRecurring(event)
        ? `Every occurrence of “${event.title}” will be removed from your timetable and calendar.`
        : `“${event.title}” will be removed from your timetable and calendar.`,
      confirmLabel: 'Delete',
    });
    if (!confirmed) return;
    const undo = deleteEvent(event.id);
    modal.close();
    undoToast('Event deleted', undo);
  };

  modal.panel.addEventListener('click', (e) => {
    const noteButton = e.target.closest('[data-open-note]');
    if (noteButton) {
      modal.close();
      navigate(`notes/${noteButton.dataset.openNote}`);
      return;
    }
    const button = e.target.closest('[data-action]');
    if (!button) return;
    const { action } = button.dataset;

    if (action === 'edit') {
      modal.close();
      openEventForm({ event: getEvent(event.id) });
    } else if (action === 'duplicate') {
      const copy = duplicateEvent(event.id);
      modal.close();
      toast('Event duplicated — adjust the copy below');
      openEventForm({ event: copy });
    } else if (action === 'open-module') {
      modal.close();
      navigate(`modules/${event.moduleId}`);
    } else if (action === 'new-note') {
      const note = createNote({ title: `${event.title} notes`, eventId: event.id, moduleId: event.moduleId });
      modal.close();
      navigate(`notes/${note.id}`);
    } else if (action === 'delete') {
      if (isRecurring(event) && date) {
        openMenu(button, [
          {
            label: `Skip ${formatDate(date, { weekday: 'short', day: 'numeric', month: 'short' })} only`,
            icon: 'skip',
            onSelect: () => {
              const before = getEvent(event.id);
              skipOccurrence(event.id, date);
              modal.close();
              undoToast('Occurrence removed', () => restoreEvent(before));
            },
          },
          { label: 'Delete every week…', icon: 'trash', danger: true, onSelect: removeSeries },
        ], { align: 'start', label: 'Delete options' });
      } else {
        removeSeries();
      }
    }
  });

  return modal;
}
