// Formatting helpers that respect the user's settings (12/24h clock etc.).

import { formatHour, formatTime, minutesToTime } from '../lib/dates.js';
import { getState } from './store.js';

const timeFormat = () => getState().settings.timeFormat;

export const fmtTime = (time) => formatTime(time, timeFormat());
export const fmtMinutes = (minutes) => formatTime(minutesToTime(minutes), timeFormat());
export const fmtHour = (hour) => formatHour(hour, timeFormat());
export const fmtTimeRange = (start, end) => `${fmtTime(start)} – ${fmtTime(end)}`;
