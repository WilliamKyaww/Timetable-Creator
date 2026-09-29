# Termwise

A student timetable, calendar, weekly planner and task manager in one place. It runs entirely in your browser, with no account, no backend and no build step.

![Dashboard](docs/screenshots/dashboard.png)

Termwise gives you one connected system for a university term. For example, you add a task like *Cloud Computing Coursework*, link it to the *Cloud Computing* module and give it a due date. It then appears on the dashboard, the task board, the calendar, the weekly planner and the module's own page. You only enter it once.

## Features

**Dashboard**
- Today's date and a live clock, plus a summary of today's classes and tasks
- The next class, with a countdown and location, and a "Now" indicator during a class
- Today's schedule, today's tasks with quick add, and overdue work
- Upcoming deadlines, classes and tasks (tabbed)
- Weekly task progress and a compact overview of the week's timetable

**Timetable**
- A weekly time grid (Mon–Sun or your chosen first day), 06:00–23:00 by default, that fits the whole day on screen where there's room
- Events can start at any time: 09:15 → 10:45 takes up exactly 90 minutes
- Overlapping events sit side by side
- Click an empty slot to add a class there. Drag an event to move it, or drag its bottom edge to change its length (mouse). Every change can be undone.
- Details view with **Edit**, **Duplicate** and **Delete**. For a weekly class you can skip a single week or delete every week.
- **Apply to similar sessions:** if an event shares its name and type with other events (e.g. four "Gym" sessions across the week), the edit form offers an "Apply to all N sessions" switch (off by default). A new duration goes to every session, a moved start time shifts them all by the same amount, and changed details (location, module, colour, notes…) are copied. Each session keeps its own day. After dragging or resizing one of them, the toast offers **Apply to all** too. Either way it's one step to undo.
- Weekly or one-off events. Weekly classes can follow **university teaching weeks** such as "Weeks 1-6, 8-11, 13", worked out from your term dates. Breaks like the Christmas vacation aren't counted, and the toolbar shows e.g. "Semester 1 · Week 5".
- Every module has its own colour, starting from a set of well-separated defaults. You can recolour a module by clicking its chip in the module legend above the grid, from the module's page, or in the module form. Each change can be undone.
- Every event type belongs to a **category**:
  - **Classes:** lectures, labs, workshops, tutorials, exams
  - **Study:** study sessions, dissertation, revision, coursework
  - **Extracurricular:** societies, startups, meetings
  - **Social**
  - **Wellbeing:** gym, running, reading, meditation, music
  - **Life admin:** errands, appointments, travel
  - **Other**

  There are built-in types for each, and you can add your own custom types.
- A **Classes only / Full schedule** toggle. In Full schedule you can pick any combination of categories to show, for example Classes + Study, or Wellbeing + Social. Self-directed time is hatched so classes stand out.
- A **Filters** menu for module and event type. Clicking a module chip lets you recolour that module or show only its events.
- A **Fit to screen** toggle (the icon next to Classes only / Full schedule) shrinks the whole day so it fits without scrolling. Hover over any block whose text is cut off to see its full details.

**Profiles**
- Keep separate timetables, for example yours and a friend's. Each profile has its own classes, modules, tasks, notes, planner and term dates, and every page shows the active profile.
- Switch profile from the sidebar or the timetable header. New profiles can start empty or copy your modules and term dates (and optionally your classes).
- Export a single profile to share it; importing it adds it as a new profile without touching yours.

**Calendar**
- Month, week and day views, with Previous, Today and Next navigation
- Shows timetable classes, personal events, tasks with due dates and assignment deadlines, each styled differently
- Filters for each category, plus tasks, deadlines, module and event type
- Personal events (gym, dentist, birthdays, travel…) share the calendar with university events

**Weekly planner**
- Goals for the week, with progress
- A card for each day with its classes, planned tasks and a free-text note
- Unplanned tasks can be dragged onto a day (or planned with a menu)

**Tasks**
- Kanban board (To do, Doing, Waiting, Done) with drag-and-drop between and within columns, plus a sortable list view
- Quick **edit** and **delete** buttons in the corner of every card. Deleting asks for confirmation and can be undone.
- Title, description, status, priority (Low, Medium, High, Urgent), due date and time, planned date, module, project, tags, subtasks with progress, notes, and created/completed dates
- Tasks can be marked as **assignments** so deadlines stand out everywhere
- Quick add in each column, a menu on each card, completion with undo
- Filters for text, status, module, priority, due date and type

**Modules**
- Name, code, lecturer, colour and description
- A page for each module showing its weekly classes, upcoming one-off events, assignments and deadlines, tasks and notes, plus contact hours and the next deadline

**Notes**
- Markdown editor that saves automatically, with a preview. Checklists in the preview can be ticked.
- Notes can be linked to a module, task, event or project, and can have tags and be pinned
- Search and filter within notes

**Everywhere**
- **Undo / redo** for every change: adding, editing, moving, completing or deleting classes, tasks, modules, notes, planner entries, settings and profiles, plus imports and "Clear all data". Use <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> or the arrows in the top bar.
  - Inside a text field, <kbd>Ctrl</kbd>+<kbd>Z</kbd> is normal text undo.
  - Typing in notes counts as one step.
  - Switching profile isn't recorded as a change.
  - The history lasts until you reload the page.
- Global search across modules, classes and events, tasks and notes (<kbd>Ctrl</kbd>+<kbd>K</kbd>)
- A **+ New** menu for creating a class, personal event, task, assignment, note or module from any page
- Light, dark and system themes; 12 or 24-hour clock; configurable hours, time interval and first day of the week
- JSON export and import with validation, and a clear-all-data option that asks you to type a confirmation
- Toast notifications with undo, confirmation dialogs, empty states and form validation
- Responsive layouts for desktop, tablet and phone, keyboard shortcuts and accessible dialogs

| | |
|---|---|
| ![Timetable](docs/screenshots/timetable.png) | ![Calendar](docs/screenshots/calendar-month.png) |
| ![Tasks](docs/screenshots/tasks.png) | ![Planner](docs/screenshots/planner.png) |
| ![Task details](docs/screenshots/task-details.png) | ![Dark mode](docs/screenshots/calendar-week-dark.png) |

## Running it locally

The app uses native ES modules. Browsers only load those over `http://`, not by opening `index.html` directly from disk, so you need a local server.

**On Windows**, double-click **`Start Termwise.bat`**. It starts the server and opens Termwise in your browser. Keep the window it opens running while you use the app, and close it to stop. If Termwise is already running, the launcher just opens another tab. It uses Node.js if it's installed and falls back to Python.

Otherwise, run either of these:

```bash
# Node.js 18+ (no dependencies to install)
npm start
# → http://localhost:5173

# or Python
python -m http.server 5173
```

Any other static file server works too. To use a different port with the Node server, set `PORT`, e.g. `PORT=8080 npm start`.

**First run:** the dashboard walks you through adding modules, classes and deadlines. If you just want to explore, choose **Load sample data** on the dashboard or in **Settings → Data**. It creates a demo term based on today's date.

### Personal timetables and backups

Keep personal timetable files and exported backups in a `timetables/` or `private/` folder at the project root. These folders are **git-ignored**, as are exported `termwise-*.json` backups and PDFs, so your schedule, modules and notes never end up in a commit.

To load a file, go to **Settings → Data → Import** and choose one of:
- **Merge into your current profile:** adds only what's new (matched by ID), so re-importing the same file never duplicates anything
- **Add as new profile:** for example, a friend's timetable
- **Replace all my data:** restores a full backup

If your university numbers its teaching weeks differently, set the dates once in **Settings → Term dates** and every class follows.


## Keyboard shortcuts

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>K</kbd> or <kbd>/</kbd> | Search |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> | Undo the last change (anywhere in the app) |
| <kbd>Ctrl</kbd>+<kbd>Y</kbd> or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> | Redo |
| <kbd>N</kbd> | New task |
| <kbd>C</kbd> | New class |
| <kbd>E</kbd> | New personal event |
| <kbd>1</kbd>–<kbd>8</kbd> | Go to Dashboard, Timetable, Calendar, Planner, Tasks, Modules, Notes or Settings |
| <kbd>←</kbd> / <kbd>→</kbd> | Previous / next week, month or day |
| <kbd>T</kbd> | Jump to today |
| <kbd>M</kbd> / <kbd>W</kbd> / <kbd>D</kbd> | Month, week or day view (calendar) |
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | Save the open form |
| <kbd>Esc</kbd> | Close a dialog or menu |
| <kbd>?</kbd> | Show all shortcuts |

## Project structure

```text
index.html                 App shell (top bar, sidebar, main panel)
Start Termwise.bat         Double-click launcher for Windows (starts the server, opens the browser)
package.json               `npm start` script
scripts/serve.mjs          Dev server with no dependencies (`--open` also opens the browser)
assets/                    Favicon and the Inter font (self-hosted, OFL licence)
docs/screenshots/          Images used in this README
timetables/                Ready-to-import timetables (Settings → Data → Import)

css/
  tokens.css               Design tokens: colours (light/dark), type scale, spacing, radii, motion
  base.css                 Reset, typography, focus styles, scrollbars
  layout.css               App shell layout
  components.css           Buttons, inputs, badges, cards, modals, menus, toasts, search
  timegrid.css             The vertical time grid shared by timetable and calendar
  views/*.css              Styles for each page
  responsive.css           Tablet and phone breakpoints

js/
  app.js                   Entry point: starts the store, theme, shell, router and shortcuts
  core/
    schema.js              Data model: constants, defaults, normalisers, import validation, migrations
    storage.js             The only module that touches localStorage
    store.js               Immutable state container with subscriptions and batched saving
    router.js              Hash router (#/tasks, #/modules/<id>) and view lifecycle
    format.js              Time formatting that follows the user's settings
    ui-prefs.js            View preferences for each device (filters, calendar mode)
  models/                  Domain logic, one file per record type
    events.js  occurrences.js  tasks.js  modules.js  notes.js  terms.js
    event-types.js  planner.js  profiles.js  settings.js  sample-data.js
  lib/                     Pure helpers with no app state
    html.js                Tagged template that escapes everything by default
    dates.js  utils.js  dom.js  markdown.js
    weeks.js               Teaching-week numbering and "1-6, 8-11, 13" parsing
    sortable.js            Drag-and-drop between lists using pointer events (mouse and touch)
  ui/                      App-wide UI: modal, toast, menu, forms, icons, search, shell, shortcuts, theme, quick-add
  components/              Pieces shared between views: time grid, task card, task actions, event details,
                           profile switcher, module colour menu, import dialog
  forms/                   Event, task and module forms
  views/                   One module per page: dashboard, timetable, calendar, planner, tasks, modules, notes, settings
```

### How it fits together

```text
 form / drag / click ──► models/*.js ──► core/store.js ──► core/storage.js (localStorage)
                             ▲                 │
                             │                 ▼ subscribe (batched per frame)
                        views/*.js ◄──── core/router.js re-renders the current view
```

- **Views never write to storage.** They call model functions (`createTask`, `moveEvent`, `deleteModule`…). The model functions apply business rules and commit a new, immutable state to the store.
- **Every record goes through a normaliser** in `schema.js`, whether it comes from a form, from localStorage or from an imported backup. This keeps data valid and dangling references repaired, and makes schema migrations a single-file change.
- **Recurring events are stored once and expanded on demand** (`models/occurrences.js`). New recurrence rules only need to be added to `occursOn`.
- **Rendering** uses the `html` tagged template, which escapes every value unless it is explicitly marked safe, so user content cannot inject markup. Views re-render from state when it changes, while keeping focus, cursor position and scroll position.

## Data model

All data lives in one document. Each profile has its own **workspace**, and settings are shared by all profiles:

```js
{
  version: 3,
  activeProfileId: 'profile_me',
  profiles: [{ id: 'profile_me', name: 'Me', colour: '#5b6cf0' }],
  workspaces: {
    profile_me: {
      events: [],      // timetable classes and personal events
      tasks: [],       // tasks and assignments
      modules: [],
      notes: [],
      eventTypes: [],  // built-in and custom
      planner: { dayNotes: { '2026-09-29': '…' }, weekGoals: { '2026-09-28': [{ id, title, done }] } },
      terms: [{ id, name: 'Semester 1', startDate: '2026-09-28', endDate: '2027-02-05',
                breaks: [{ startDate: '2026-12-21', endDate: '2027-01-10' }] }],
    },
  },
  settings: { theme, weekStartsOn, dayStartHour, dayEndHour, timeInterval, timeFormat, showWeekends,
              colourBy, defaultEventDuration, defaultPriority, defaultTaskView },
}
```

The store gives the rest of the app a flattened view of the **active** workspace (`getState().events`, …), so views don't need to know about profiles.

Older data is migrated automatically:
- Version 1 data becomes a profile called "Me".
- Version 2 data has its event types regrouped into the new categories.

An event (weekly or one-off):

```js
{
  id: 'evt_…', title: 'Algorithm Analysis Lecture',
  typeId: 'lecture', moduleId: 'mod_…',  // the type's group gives the category
  day: 'monday',                     // weekday used for weekly events
  date: null,                        // ISO date used for one-off events
  startTime: '09:15', endTime: '10:45',
  recurrence: {
    freq: 'weekly', interval: 1, startDate: null, endDate: null,
    exceptions: ['2026-10-12'],        // skipped dates
    termId: 'term_…', weeks: [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 13],  // teaching weeks (empty = every week of the term)
  },
  location: 'Main Building, Room 1.02', lecturer: 'Dr Example', notes: '',
  colour: null,                      // null = use the module or event type colour
  createdAt, updatedAt,
}
```

A task:

```js
{
  id: 'task_…', title: 'Cloud Computing Coursework', description: '',
  kind: 'assignment',                // or 'task'
  status: 'doing',                   // todo | doing | waiting | done
  priority: 'high',                  // low | medium | high | urgent
  dueDate: '2026-09-30', dueTime: '16:00', plannedDate: null,
  moduleId: 'mod_…', project: 'University', tags: ['coursework'],
  subtasks: [{ id, title: 'Read specification', done: true }],
  notes: '', order: 1000,            // order sets the position within a board column
  createdAt, updatedAt, completedAt,
}
```

Modules have `{ id, name, code, lecturer, colour, description }`. Notes have `{ id, title, content, tags, moduleId, taskId, eventId, project, pinned, createdAt, updatedAt }`. Dates are stored as local `YYYY-MM-DD` strings and times as `HH:MM`, so they never shift between time zones.

## Persistence, backup and restore

- Data is saved to **localStorage** under `termwise:data` straight after every change. Several changes made at once are written together. Refreshing the page or restarting the browser keeps everything.
- View preferences (calendar mode, filters) are stored separately under `termwise:ui`, and the theme under `termwise:theme` so it can be applied before the page first paints.
- Changes made in another open tab are picked up automatically.
- If the stored data is ever unreadable, Termwise starts a fresh planner **and keeps the unreadable copy** under a separate key rather than overwriting it.

**Export:** *Settings → Data → Export* downloads every profile as `termwise-backup-YYYY-MM-DD.json`. *Settings → Profiles → Export* (download icon) saves a single profile, for example to share with a friend.

```json
{ "app": "termwise", "version": 2, "exportedAt": "…", "data": { "profiles": [], "workspaces": {}, "settings": {} } }
```

**Import:** *Settings → Data → Import* checks the file before touching anything. It rejects files that aren't JSON, aren't Termwise backups or come from a newer version. It then shows what the file contains and lets you choose:
- **Merge into your current profile:** only adds records you don't already have (matched by ID), so importing the same file twice never creates duplicates
- **Add as new profile(s):** e.g. a friend's timetable; your existing data is kept
- **Replace all my data:** everything is restored from the backup

It also reports any invalid records it will skip. Version 1 backups and bare state objects are accepted too.

**Clear all data** removes every profile and all its data after you type `DELETE`. Your settings are kept.

> localStorage belongs to one browser on one device. Export a backup regularly if you depend on the app, and before clearing your browser data.

## Browser support and accessibility

Termwise targets current versions of Chrome, Edge, Firefox and Safari. It uses `<dialog>`, the Popover API, `color-mix()` and container queries.

Accessibility work includes:
- Semantic landmarks, headings and labelled controls
- Real `<button>` elements for every action
- Visible focus rings, and focus moved to the page heading after navigation
- Native modal dialogs with focus trapping and Escape to close
- Menus that work with arrow keys
- The search box is a proper ARIA combobox
- Status and priority are never shown by colour alone (text labels, icons and shapes as well)
- Text meets WCAG AA contrast in both themes (checked with axe-core)
- Reduced motion is respected

Drag-and-drop always has a keyboard or menu alternative.

## Roadmap

The architecture leaves room for the following. None of these are implemented yet:

- ICS import and export; Google Calendar and Outlook sync
- Importing a university timetable directly from the timetable website (for now, a backup file like the one in `timetables/` does the job)
- Showing two profiles side by side to find shared free time
- More recurrence rules (daily, custom weekdays, monthly), recurring tasks and editing a single occurrence
- Exam timetables, grade tracking and academic progress
- Study sessions, a Pomodoro timer and habit tracking
- Statistics and analytics
- An AI study assistant
- Cloud sync, accounts and collaboration, which could be added by replacing `core/storage.js` with a sync-aware backend

## Renaming

"Termwise" is just a working name. To rebrand, change it in `index.html` (the `<title>`, the top-bar brand and the `termwise:theme` key in the inline theme script), `js/core/router.js` (`APP_NAME`), and `APP_ID` in `js/core/schema.js`. Changing `APP_ID` also changes the storage keys, so export your data first.
