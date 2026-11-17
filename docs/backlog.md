# Development backlog

Status: `[x]` completed, `[~]` partially completed, `[ ]` outstanding.
The longer-term product roadmap remains in [README.md](../README.md#roadmap).

## Calendar inclusion — 12 October 2026

- [x] Add **Add to Calendar** to the existing event creation/edit form and
  task details form, reusing `.checkbox`, `.check-label` and `.field__hint`.
- [x] Persist nullable `includeInCalendar` preferences in schema version 5.
  `null` follows the default; booleans represent explicit choices. Existing
  records and imported workspaces gain `null` without changing their IDs.
- [x] Preserve event defaults: class/study/wellbeing off; other groups on.
  Allow any event category to opt in, including recurring classes.
- [x] Default dated assignments to inclusion; preserve explicit opt-outs
  through reload, unrelated edits, completion and kind changes.
- [x] Retain dated ordinary tasks' existing inclusion behaviour, with the
  same checkbox. Assignment → Task changes the source/style to Tasks and
  keeps the preference. An explicit opt-out also survives conversion back.
- [x] Derive Calendar content from the original records using
  `collectCalendarItems()`; create no duplicate event or deadline records.
- [x] Show existing due times in deadline/task chips. Undated assignments
  produce no deadline. Completed assignments retain their deadline.
- [x] Keep recurrence, teaching weeks, exceptions, undo/redo, profiles,
  archived boards, import/merge and Calendar filters working.
- [x] Respect visibility and filters in the Calendar day task summary.
  Previously that summary bypassed source, module and event-type filters.
- [x] Carry previous `calendar.show` filters into `calendar.sources`, with
  class/study/wellbeing initially enabled as filters. Later user filter
  opt-outs persist independently of record inclusion.
- [x] Add and run 14 Node regression tests and an isolated Electron UI suite.
  Exercise real forms, reload, three Calendar modes, period navigation and
  all nine routes; inspect desktop/mobile captures and labelled controls.
- [x] Update README and write the dated implementation journal for Claude.
- [~] Verify the Windows installer: `npm run dist` failed twice with the
  documented `EPERM` renaming `dist/win-unpacked.tmp` to `dist/win-unpacked`.
  Source syntax and actual Electron UI checks passed. Per AGENTS.md, stop
  agent build retries; the user must rerun the installer build locally.
- [ ] Check Tab/Space focus appearance, screen-reader announcements and
  touch interaction in a visible application. Hidden offscreen windows
  cannot reliably verify native keyboard focus modality. No new axe audit
  was run; the new inputs inherit the existing labelled checkbox styling.
- [ ] Verify a rebuilt installed app closes/reopens with the saved choices,
  using a backup first. Automated checks cover actual reload and localStorage
  reinitialisation, not a completed install/restart cycle.

## Follow-up notes for Claude

- Preserve the single store and nullable preference semantics. Calendar
  filters and archived boards can still hide an included record; do not
  reset record preferences to compensate for filters.
- `Task` / `Assignment` is `task.kind`. The free-text `task.project` field
  labelled **Project / category** is unrelated and must not drive defaults.
- Deadlines retain the existing all-day lane in week/day views; their due
  time is shown as metadata, not converted into an invented duration.
- Do not apply the preference to Dashboard, Planner, module pages, study
  progress or the Timetable: those surfaces still use their existing data.
- A future test improvement is visible-window keyboard/accessibility
  automation. No dependencies or unrelated architecture changes were added.
- [ ] Investigate the pre-existing simulated-clock reload ordering:
  Calendar initialises its cursor before `initClock()` restores the offset.
  A simulation in another month may need Today after reload. The UI suite
  explicitly selects Today; no unrelated clock/router change was made here.

Implementation details and validation results:
[session journal](journal/2026-10-12.md).

## Google Calendar sync — 17 November 2026

- [x] One-way sync into a dedicated **Temporal** calendar, created with the
  narrow `calendar.app.created` scope (no access to other calendars).
- [x] Sign-in in the system browser: OAuth for installed apps with PKCE, a
  one-off 127.0.0.1 listener, the granted scope checked, and the refresh
  token encrypted with `safeStorage` in the main process only.
- [x] Stateless reconcile: `temporalKey`/`temporalHash` private extended
  properties; insert, rewrite or delete only what differs; ignore single
  occurrences changed in Google; recreate a deleted calendar; retry 429/5xx
  and refresh a 401 once; keep going when Google rejects one event.
- [x] Weekly events as one RRULE with EXDATEs taken from `occursOn()`, so
  teaching weeks, breaks, skipped dates and intervals match exactly.
- [x] Settings card for every state (setup, connect, waiting for the
  browser, connected, reconnect), guided Google Cloud setup that accepts the
  downloaded JSON, profile and Classes / Deadlines and tasks switches,
  Sync now, Disconnect with optional calendar removal, Calendar header
  status button. Auto-sync 3 s after changes, at start-up and when online.
- [x] 16 Node tests: mapping checked date by date against `occursOn()`,
  reconcile, API retries/refresh, PKCE, token exchange and a real loopback
  round trip. Existing Node and Electron UI suites still pass. Real IPC
  handlers exercised in a disposable profile; every card state captured
  in light, dark and phone widths.
- [ ] Connect a real Google account end to end. Needs an OAuth client
  (README → Google Calendar setup); no Google credentials were available
  to the agent, so Google itself was replaced by fakes in the tests.
- [ ] Rebuild the installer (`npm run dist`) and check an installed copy
  keeps the connection across restarts.
- [ ] Possible next steps: read-only overlay of Google events in Temporal;
  per-category reminders; Google event IDs derived from record IDs.
