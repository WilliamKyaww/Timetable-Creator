// Saving a drag/resize from the time grid, with a toast that can mirror the
// change onto similar sessions (e.g. every "Gym") or undo it.

import { fmtMinutes } from '../core/format.js';
import { formatDate, formatDuration, timeToMinutes, weekdayKey } from '../lib/dates.js';
import {
  applyEditToSimilar, getEvent, isRecurring, moveEvent, restoreEvent, similarEvents,
} from '../models/events.js';
import { toast } from '../ui/toast.js';

function describe(before, { date, startMin, endMin }) {
  const range = `${fmtMinutes(startMin)}–${fmtMinutes(endMin)}`;
  const sameDay = isRecurring(before) ? before.day === weekdayKey(date) : before.date === date;
  if (sameDay && startMin === timeToMinutes(before.startTime)) {
    // Non-breaking space keeps "1h 30m" together when the toast wraps.
    return `${before.title} is now ${range} (${formatDuration(endMin - startMin).replace(/ /g, ' ')})`;
  }
  const day = formatDate(date, isRecurring(before) ? { weekday: 'short' } : { weekday: 'short', day: 'numeric', month: 'short' });
  return isRecurring(before) ? `Moved every week to ${day} ${range}` : `Moved to ${day} ${range}`;
}

/** Saves a moved or resized event and offers "Apply to all" / "Undo". */
export function saveMove(change) {
  const before = getEvent(change.eventId);
  if (!before) return;
  moveEvent(change.eventId, change);
  const similarCount = similarEvents(before).length;
  const actions = [];
  if (similarCount) {
    actions.push({
      label: `Apply to all ${similarCount + 1}`,
      onClick: () => {
        const after = getEvent(before.id);
        if (!after) return;
        const updated = applyEditToSimilar(before, after);
        toast(`Updated ${updated} other “${before.title}” ${updated === 1 ? 'session' : 'sessions'} too`);
      },
    });
  }
  actions.push({
    label: 'Undo',
    onClick: () => {
      restoreEvent(before);
      toast('Change undone', { type: 'info', duration: 2200 });
    },
  });
  toast(describe(before, change), { actions, duration: similarCount ? 9000 : 6000 });
}
