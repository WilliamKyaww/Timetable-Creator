# Termwise

A student timetable, calendar, weekly planner and task manager in one place. It's a Windows desktop app with no account and no backend. Everything stays on your computer.

![Dashboard](docs/screenshots/dashboard.png)

Termwise gives you one connected system for a university term. For example, you add a task like *Cloud Computing Coursework*, link it to the *Cloud Computing* module and give it a due date. It then appears on the dashboard, the task board, the calendar, the weekly planner and the module's own page. You only enter it once.

## Features

**Dashboard**
- Today's date and a live clock, and what's left today: e.g. "You have 2 classes and 3 tasks remaining today, plus 1 overdue task." Classes count until they start, and tasks until they're done.
- Your next class today, e.g. "Your next class is Cloud Computing lecture at WAVB01 (Wavy Top) at 10:00." It only looks at today, and moves on once a class has started.
- The greeting, summary and next class stay at the top while you scroll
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
- A page for each module showing its weekly classes, study progress, upcoming one-off events, assignments and deadlines, tasks and notes, plus contact hours and the next deadline

**Study progress**
- Track every lecture and workshop, week by week, for each module. Each session moves along one ladder: **Attended → Reviewed → Revised → Tested → Confident**.
  - Click a stage to set it. Click the current stage again to step back one.
  - Each stage includes the ones before it, so there's one click per session rather than five checkboxes.
  - A session that was cancelled can be marked **Didn't run** (⋯ menu), so it doesn't count.
- **Only what's relevant now:**
  - The current teaching week is shown in full.
  - Earlier weeks are folded into one line, with a "to catch up" count for sessions you haven't attended.
  - Future weeks stay hidden until you turn on **Show all weeks**, and then they appear greyed out.
  - In reading week or a break, the card says when the module's next week starts.
- Each module has a plan: its teaching weeks (e.g. "1-6, 8-11, 13") and its lectures and workshops per week. The plan is suggested from the timetable, and you can change it with **Plan**:
  - Lecture-type classes count one lecture per hour, so a 2-hour lecture becomes Lecture 1 and Lecture 2.
  - Other classes (workshops, labs, practicals, tutorials) count as one workshop each.
- A summary per module: how many sessions so far, a bar showing how far along they are, and what to catch up on
- On the **Progress** page (all modules) and on each module's page. Every change can be undone.

**Notes**
- Markdown editor that saves automatically, with a preview. Checklists in the preview can be ticked.
- Notes can be linked to a module, task, event or project, and can have tags and be pinned
- Search and filter within notes

**Everywhere**
- **Undo / redo** for every change: adding, editing, moving, completing or deleting classes, tasks, modules, notes, planner entries, study progress, settings and profiles, plus imports and "Clear all data". Use <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> or the arrows in the top bar.
  - Inside a text field, <kbd>Ctrl</kbd>+<kbd>Z</kbd> is normal text undo.
  - Typing in notes counts as one step.
  - Switching profile isn't recorded as a change.
  - The history lasts until you reload the page.
- Global search across modules, classes and events, tasks and notes (<kbd>Ctrl</kbd>+<kbd>K</kbd>)
- A **+ New** menu for creating a class, personal event, task, assignment, note or module from any page
- Light, dark and system themes; 12 or 24-hour clock; configurable hours, time interval and first day of the week
- JSON export and import with validation, and a clear-all-data option that asks you to type a confirmation
- Toast notifications with undo, confirmation dialogs, empty states and form validation
- Page headers stay at the top while you scroll. Timetable, Calendar, Tasks and Notes fill the window and scroll inside it.
- Responsive layouts for desktop, tablet and phone, keyboard shortcuts and accessible dialogs

| | |
|---|---|
| ![Timetable](docs/screenshots/timetable.png) | ![Calendar](docs/screenshots/calendar-month.png) |
| ![Tasks](docs/screenshots/tasks.png) | ![Planner](docs/screenshots/planner.png) |
| ![Task details](docs/screenshots/task-details.png) | ![Dark mode](docs/screenshots/calendar-week-dark.png) |

## Installing and running

Termwise runs in its own window using [Electron](https://www.electronjs.org/). It doesn't use a local server or port, so it never clashes with other projects on `localhost`. You need [Node.js](https://nodejs.org) 22.12 or newer to build it.

```bash
npm install     # once, and again after pulling changes that touch package.json
```

**Install it like a normal app:**

```bash
npm run dist    # builds dist\Termwise Setup <version>.exe
```

Run the installer in `dist\`. It installs for your Windows user only, so it doesn't need admin rights, and adds **Termwise** to the Start menu and the desktop. The installer isn't code-signed. Windows usually runs installers you built yourself without complaint, but if you copy one to another PC, SmartScreen may say "Windows protected your PC". Choose **More info → Run anyway**.

After you change the code, run `npm run dist` again and reinstall. Your data isn't stored in the install folder, so it's kept.

If the build stops with `EPERM: operation not permitted, rename …`, antivirus was scanning the new files. Just run `npm run dist` again.

**While developing:**

```bash
npm start       # opens the app straight from the source files
```

Press <kbd>Ctrl</kbd>+<kbd>R</kbd> (or <kbd>F5</kbd>) to reload after editing HTML, CSS or JS. Restart `npm start` after editing `electron/main.js`. <kbd>F12</kbd> opens the developer tools.

To try time-based features on another day or time, such as the dashboard's next class or the current teaching week, use **Settings → Developer → Simulate date & time**.
- The whole app's clock moves to that moment and keeps running from there.
- A yellow "Simulated" badge stays in the top bar while it's on. Click its × to go back to real time.
- Reloading keeps the simulation; restarting Termwise ends it.
- Your data isn't changed: new records still get real timestamps.
- It lives in `js/core/clock.js`, which explains how to remove it.

Only one Termwise window runs at a time, so two copies can't overwrite each other's data. Opening it again brings the existing window to the front. `npm start` and the installed app share the same data.

**First run:** the dashboard walks you through adding modules, classes and deadlines. If you just want to explore, choose **Load sample data** on the dashboard or in **Settings → Data**. It creates a demo term based on today's date.

### Personal timetables and backups

Keep personal timetable files and exported backups in a `timetables/` or `private/` folder at the project root. These folders are **git-ignored**, as are exported `termwise-*.json` backups and PDFs, so your schedule, modules and notes never end up in a commit.

To load a file, go to **Settings → Data → Import** and choose one of:
- **Merge into your current profile:** adds only what's new (matched by ID), so re-importing the same file never duplicates anything
- **Add as new profile:** for example, a friend's timetable
- **Replace all my data:** restores a full backup

If your university numbers its teaching weeks differently, set the dates once in **Settings → Term dates** and every class follows.

### Moving your data from the old browser version

Termwise used to run in a browser at `http://localhost:5173`. That data stays in the browser, and the desktop app can't read it. To bring it across:

1. Check out a commit from before the desktop app, e.g. `7e20154`, and run `npm start` there. Make sure nothing else is using port 5173 first: the browser keeps data per address, so another port shows an empty planner.
2. Open `http://localhost:5173` in the browser you used before and choose **Settings → Data → Export**.
3. Switch back to the latest code and open the desktop app. Go to **Settings → Data → Import** and choose **Replace all my data**.


## Keyboard shortcuts

| Keys | Action |
|---|---|
| <kbd>Ctrl</kbd>+<kbd>K</kbd> or <kbd>/</kbd> | Search |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> | Undo the last change (anywhere in the app) |
| <kbd>Ctrl</kbd>+<kbd>Y</kbd> or <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> | Redo |
| <kbd>N</kbd> | New task |
| <kbd>C</kbd> | New class |
| <kbd>E</kbd> | New personal event |
| <kbd>1</kbd>–<kbd>9</kbd> | Go to Dashboard, Timetable, Calendar, Planner, Tasks, Modules, Progress, Notes or Settings |
| <kbd>←</kbd> / <kbd>→</kbd> | Previous / next week, month or day |
| <kbd>T</kbd> | Jump to today |
| <kbd>M</kbd> / <kbd>W</kbd> / <kbd>D</kbd> | Month, week or day view (calendar) |
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | Save the open form |
| <kbd>Esc</kbd> | Close a dialog or menu |
| <kbd>?</kbd> | Show all shortcuts |
| <kbd>Ctrl</kbd>+<kbd>=</kbd> / <kbd>Ctrl</kbd>+<kbd>-</kbd> / <kbd>Ctrl</kbd>+<kbd>0</kbd> | Zoom in, zoom out, reset zoom |
| <kbd>Ctrl</kbd>+<kbd>R</kbd> or <kbd>F5</kbd> | Reload the window |
| <kbd>F12</kbd> | Developer tools |

## Project structure

```text
index.html                 App shell (top bar, sidebar, main panel)
package.json               Scripts (`npm start`, `npm run dist`) and the installer settings ("build")
electron/
  main.js                  Desktop shell: window, app:// protocol, shortcuts, links, single instance
  preload.cjs              The small bridge the page can use (window.termwiseDesktop)
assets/                    App icon, favicon and the Inter font (self-hosted, OFL licence)
docs/screenshots/          Images used in this README
timetables/                Ready-to-import timetables (Settings → Data → Import)
dist/                      Built installer (git-ignored)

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
  theme-boot.js            Applies the saved theme before first paint (no light flash)
  core/
    schema.js              Data model: constants, defaults, normalisers, import validation, migrations
    storage.js             The only module that touches localStorage
    store.js               Immutable state container with subscriptions and batched saving
    router.js              Hash router (#/tasks, #/modules/<id>) and view lifecycle
    clock.js               Simulated date and time for testing (Settings → Developer)
    format.js              Time formatting that follows the user's settings
    ui-prefs.js            View preferences for each device (filters, calendar mode)
  models/                  Domain logic, one file per record type
    events.js  occurrences.js  tasks.js  modules.js  notes.js  terms.js
    event-types.js  planner.js  progress.js  profiles.js  settings.js  sample-data.js
  lib/                     Pure helpers with no app state
    html.js                Tagged template that escapes everything by default
    dates.js  utils.js  dom.js  markdown.js
    weeks.js               Teaching-week numbering and "1-6, 8-11, 13" parsing
    sortable.js            Drag-and-drop between lists using pointer events (mouse and touch)
  ui/                      App-wide UI: modal, toast, menu, forms, icons, search, shell, shortcuts, theme, quick-add
  components/              Pieces shared between views: time grid, task card, task actions, event details,
                           profile switcher, module colour menu, import dialog, study progress card
  forms/                   Event, task, module and teaching-plan forms
  views/                   One module per page: dashboard, timetable, calendar, planner, tasks, modules, progress,
                           notes, settings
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
- **"Now" comes from one place:** `now()` and `todayISO()` in `lib/dates.js`. Anything that depends on the current date or time uses them rather than `new Date()`, so the simulated clock applies everywhere.
- **Page headers:**
  - On any page that scrolls the panel, the header goes inside `<div class="view-sticky">` so it stays at the top. A divider appears when content scrolls under it.
  - `ui/shell.js` keeps focused and scrolled-to content clear of the header.
  - Pages that fill the panel (`.view--fill`) scroll inside it and don't need the wrapper.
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
      progress: { mod_…: { '3:L2': 'reviewed', '3:W1': 'skipped' } },  // teaching week : Lecture 2 / Workshop 1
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

Modules have `{ id, name, code, lecturer, colour, description, teaching }`.
- `teaching` is the plan for study progress, `{ termId, weeks: [1, 2, …], lectures: 2, workshops: 1 }`.
- It's `null` while the plan is suggested from the timetable.
- Zero lectures and workshops means the module isn't tracked.

Study progress stores one stage per session: `attended`, `reviewed`, `revised`, `tested`, `confident`, or `skipped` for a session that didn't run. Sessions with no progress aren't stored. Notes have `{ id, title, content, tags, moduleId, taskId, eventId, project, pinned, createdAt, updatedAt }`. Dates are stored as local `YYYY-MM-DD` strings and times as `HH:MM`, so they never shift between time zones.

## Persistence, backup and restore

- Data is saved to **localStorage** under `termwise:data` straight after every change. Several changes made at once are written together. Reloading or restarting the app keeps everything.
- The app keeps localStorage in its own folder, `%APPDATA%\Termwise` (with the window size and position in `window-state.json`). Uninstalling or reinstalling doesn't remove it, and clearing your web browser's data doesn't touch it.
- View preferences (calendar mode, filters) are stored separately under `termwise:ui`, and the theme under `termwise:theme` so it can be applied before the page first paints.
- If the stored data is ever unreadable, Termwise starts a fresh planner **and keeps the unreadable copy** under a separate key rather than overwriting it.

**Export:** *Settings → Data → Export* saves every profile as `termwise-backup-YYYY-MM-DD.json`, and asks where to save it. *Settings → Profiles → Export* (download icon) saves a single profile, for example to share with a friend.

```json
{ "app": "termwise", "version": 2, "exportedAt": "…", "data": { "profiles": [], "workspaces": {}, "settings": {} } }
```

**Import:** *Settings → Data → Import* checks the file before touching anything. It rejects files that aren't JSON, aren't Termwise backups or come from a newer version. It then shows what the file contains and lets you choose:
- **Merge into your current profile:** only adds records you don't already have (matched by ID), so importing the same file twice never creates duplicates
- **Add as new profile(s):** e.g. a friend's timetable; your existing data is kept
- **Replace all my data:** everything is restored from the backup

It also reports any invalid records it will skip. Version 1 backups and bare state objects are accepted too.

**Clear all data** removes every profile and all its data after you type `DELETE`. Your settings are kept.

> Your data lives on this one computer. Export a backup regularly (for example into OneDrive) if you depend on the app.

## Platform and accessibility

The app itself is plain HTML, CSS and JavaScript (ES modules, no framework, no build step). Electron's bundled Chromium runs it, so it can rely on `<dialog>`, the Popover API, `color-mix()` and container queries.

The desktop shell (`electron/main.js`) serves the files from a private `app://termwise/` address rather than `file://`, which lets ES modules and localStorage work normally. It also:
- keeps the page sandboxed with no Node.js access
- opens links from notes in your default browser
- denies permission requests
- makes the Windows title bar follow the app's light/dark theme

A Content-Security-Policy in `index.html` only allows the app's own scripts.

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

"Termwise" is just a working name. To rebrand, change it in these places:
- `index.html`: the `<title>` and the top-bar brand
- `js/theme-boot.js`: the `termwise:theme` key
- `js/core/router.js`: `APP_NAME`
- `js/core/schema.js`: `APP_ID`
- `package.json`: `productName` and `build.appId`
- `electron/main.js`: `ORIGIN` and `APP_ID`

Changing `APP_ID`, `productName` or `ORIGIN` moves the stored data to a new place, so export your data first and import it again afterwards.
