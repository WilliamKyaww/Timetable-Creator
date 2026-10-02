// Optional demo data, generated relative to today so it always looks current.
// Offered on the empty dashboard and in Settings → Data.

import { getState, replaceWorkspace } from '../core/store.js';
import { addDays, startOfWeek, todayISO, weekdayKey } from '../lib/dates.js';
import { uid } from '../lib/utils.js';
import { weekKey } from './planner.js';

function weekly(day, startTime, endTime) {
  return { day, startTime, endTime, recurrence: { freq: 'weekly', interval: 1 } };
}

function subtasks(titles, doneCount) {
  return titles.map((title, index) => ({ id: uid('sub'), title, done: index < doneCount }));
}

export function buildSampleData() {
  const today = todayISO();
  const monday = startOfWeek(today, 1);
  const stamp = new Date().toISOString();
  const daysAgo = (n) => new Date(Date.now() - n * 86400000).toISOString();

  const mod = {
    algorithms: { id: uid('mod'), name: 'Algorithm Analysis', code: 'CS2410', lecturer: 'Dr Priya Shah', colour: '#5b6cf0', description: 'Complexity, divide and conquer, dynamic programming and graph algorithms.\n\nAssessment: 60% exam, 40% coursework.' },
    cloud: { id: uid('mod'), name: 'Cloud Computing', code: 'CS2520', lecturer: 'Dr Tom Hughes', colour: '#0ea5e9', description: 'Virtualisation, containers, serverless and cloud architecture patterns.' },
    distributed: { id: uid('mod'), name: 'Distributed Systems', code: 'CS2630', lecturer: 'Prof. Elena Petrova', colour: '#14b8a6', description: 'Consensus, replication, fault tolerance and distributed transactions.' },
    hci: { id: uid('mod'), name: 'Human-Computer Interaction', code: 'CS2150', lecturer: 'Dr Sam Okafor', colour: '#ec4899', description: 'User-centred design, prototyping and evaluation methods.' },
    formal: { id: uid('mod'), name: 'Formal Methods', code: 'CS2710', lecturer: 'Dr Ruth Allen', colour: '#a855f7', description: 'Specification, Z notation and program verification.' },
  };

  const events = [
    { title: 'Algorithm Analysis Lecture', typeId: 'lecture', moduleId: mod.algorithms.id, location: 'Main Building, Room 0.02', lecturer: 'Dr Priya Shah', ...weekly('monday', '09:15', '10:45') },
    { title: 'Cloud Computing Lecture', typeId: 'lecture', moduleId: mod.cloud.id, location: 'Main Lecture Theatre', lecturer: 'Dr Tom Hughes', ...weekly('monday', '14:00', '16:00') },
    { title: 'Distributed Systems Lecture', typeId: 'lecture', moduleId: mod.distributed.id, location: 'Main Building, Room 1.12', lecturer: 'Prof. Elena Petrova', ...weekly('tuesday', '10:00', '11:00') },
    { title: 'HCI Workshop', typeId: 'workshop', moduleId: mod.hci.id, location: 'Design Studio 2', lecturer: 'Dr Sam Okafor', ...weekly('tuesday', '11:30', '13:00') },
    { title: 'Cloud Computing Lab', typeId: 'lab', moduleId: mod.cloud.id, location: 'Computer Science Lab 2', notes: 'Bring laptop with Docker installed.', ...weekly('wednesday', '10:00', '12:00') },
    { title: 'Formal Methods Drop-in', typeId: 'drop-in', moduleId: mod.formal.id, location: 'Library Seminar Room 3', ...weekly('wednesday', '10:30', '11:30') },
    { title: 'Formal Methods Lecture', typeId: 'lecture', moduleId: mod.formal.id, location: 'Main Building, Room 0.02', lecturer: 'Dr Ruth Allen', ...weekly('thursday', '09:00', '10:00') },
    { title: 'Distributed Systems Lab', typeId: 'lab', moduleId: mod.distributed.id, location: 'Computer Science Lab 1', ...weekly('thursday', '13:30', '15:30') },
    { title: 'HCI Seminar', typeId: 'seminar', moduleId: mod.hci.id, location: 'Library Seminar Room 1', ...weekly('friday', '11:00', '12:00') },
    { title: 'Algorithms Tutorial', typeId: 'tutorial', moduleId: mod.algorithms.id, location: 'Main Building, Room 2.04', ...weekly('friday', '14:15', '15:00') },
    { title: 'Gym', typeId: 'exercise', location: 'Sports Centre', ...weekly('tuesday', '18:00', '19:30') },
    { title: 'Gym', typeId: 'exercise', location: 'Sports Centre', ...weekly('thursday', '18:00', '19:00') },
    { title: 'Work on personal project', typeId: 'startup', ...weekly('saturday', '10:00', '12:30') },
    { title: 'Dentist appointment', typeId: 'appointment', location: 'Town Centre Dental', date: addDays(today, 2), startTime: '16:30', endTime: '17:00', recurrence: { freq: 'none' } },
    { title: 'Formal Methods Mid-term Exam', typeId: 'exam', moduleId: mod.formal.id, location: 'Sports Hall', date: addDays(monday, 24), startTime: '14:00', endTime: '16:00', recurrence: { freq: 'none' }, notes: 'Closed book. Bring student ID.' },
    { title: 'Sam’s birthday dinner', typeId: 'social', location: 'The Old Mill', date: addDays(monday, 11), startTime: '19:00', endTime: '21:30', recurrence: { freq: 'none' } },
  ].map((event) => ({ ...event, id: uid('evt'), day: event.day || weekdayKey(event.date), createdAt: stamp, updatedAt: stamp }));

  const task = (fields) => ({ id: uid('task'), createdAt: daysAgo(6), updatedAt: stamp, tags: [], subtasks: [], ...fields });
  const tasks = [
    task({ title: 'Cloud Computing Coursework', kind: 'assignment', status: 'doing', priority: 'high', dueDate: addDays(today, 1), dueTime: '16:00', moduleId: mod.cloud.id, tags: ['coursework', 'university'], order: 100, description: 'Design and deploy a scalable web service. Report of 2,500 words.', subtasks: subtasks(['Read specification', 'Research architecture', 'Design prototype', 'Implement prototype', 'Write report', 'Submit'], 3) }),
    task({ title: 'Algorithm Analysis Problem Sheet 3', kind: 'assignment', status: 'todo', priority: 'medium', dueDate: addDays(today, 4), moduleId: mod.algorithms.id, tags: ['coursework'], order: 200, subtasks: subtasks(['Question 1 – recurrences', 'Question 2 – master theorem', 'Question 3 – DP'], 1) }),
    task({ title: 'HCI prototype user study', kind: 'assignment', status: 'todo', priority: 'urgent', dueDate: addDays(today, 9), moduleId: mod.hci.id, tags: ['coursework', 'group'], order: 300 }),
    task({ title: 'Submit Distributed Systems lab report', status: 'todo', priority: 'high', dueDate: addDays(today, -1), moduleId: mod.distributed.id, order: 400 }),
    task({ title: 'Read Distributed Systems chapter 4', status: 'todo', priority: 'low', dueDate: today, plannedDate: today, moduleId: mod.distributed.id, tags: ['reading'], order: 500 }),
    task({ title: 'Formal Methods revision notes', status: 'todo', priority: 'medium', plannedDate: addDays(today, 2), moduleId: mod.formal.id, tags: ['revision'], order: 600 }),
    task({ title: 'Email lecturer about extension', status: 'waiting', priority: 'medium', moduleId: mod.cloud.id, order: 700, notes: 'Sent Monday — waiting for reply.' }),
    task({ title: 'Grocery shopping', status: 'todo', priority: 'low', plannedDate: addDays(today, 1), project: 'Personal', order: 800 }),
    task({ title: 'Work on startup pitch deck', status: 'todo', priority: 'medium', project: 'Startup', order: 900 }),
    task({ title: 'Read "Time, Clocks and the Ordering of Events"', status: 'todo', priority: 'low', project: 'Research', moduleId: mod.distributed.id, tags: ['reading', 'paper'], order: 1000 }),
    task({ title: 'Renew library books', status: 'done', priority: 'low', dueDate: addDays(today, -1), completedAt: daysAgo(1), order: 1100 }),
    task({ title: 'Set up Git repository for dissertation', status: 'done', priority: 'medium', project: 'Dissertation', completedAt: daysAgo(2), order: 1200 }),
  ];
  const courseworkTask = tasks[0];

  const notes = [
    { title: 'Cloud Computing – Lecture 3', moduleId: mod.cloud.id, tags: ['lecture'], content: '# Containers vs VMs\n\n- **VMs** virtualise hardware; each runs a full guest OS\n- **Containers** share the host kernel — faster start-up, smaller images\n\n## To follow up\n\n- [x] Install Docker Desktop\n- [ ] Try the Kubernetes tutorial\n- [ ] Compare AWS Fargate vs Lambda for the coursework\n\n> Key idea: design for failure.' },
    { title: 'Coursework architecture plan', moduleId: mod.cloud.id, taskId: courseworkTask.id, tags: ['coursework'], content: '## Architecture\n\n1. API gateway\n2. Stateless service in containers\n3. Managed database with read replicas\n\nUse `docker compose` locally.' },
    { title: 'Questions for Dr Shah', moduleId: mod.algorithms.id, pinned: true, tags: ['questions'], content: '- Is amortised analysis examinable?\n- Can we use Python for the problem sheets?' },
    { title: 'Dissertation ideas', project: 'Dissertation', tags: ['ideas'], content: '# Ideas\n\n- Offline-first sync for student planners\n- Energy-aware scheduling in serverless platforms\n- Accessibility audit tooling for university websites' },
  ].map((note) => ({ id: uid('note'), createdAt: daysAgo(3), updatedAt: daysAgo(1), ...note }));

  const goals = [
    { id: uid('goal'), title: 'Finish the Cloud Computing coursework', done: false },
    { id: uid('goal'), title: 'Go to the gym twice', done: true },
    { id: uid('goal'), title: 'Start the HCI prototype', done: false },
  ];

  // A 12-week term that is currently in week 4, so the Progress page has history.
  const termStart = addDays(monday, -21);
  const term = { id: uid('term'), name: 'Semester 1', startDate: termStart, endDate: addDays(termStart, 81), breaks: [] };

  return {
    modules: Object.values(mod).map((module) => ({ ...module, createdAt: stamp, updatedAt: stamp })),
    events,
    tasks,
    notes,
    terms: [term],
    planner: {
      dayNotes: { [today]: 'Ask about the coursework extension after the lecture.' },
      weekGoals: { [weekKey(startOfWeek(today, getState().settings.weekStartsOn))]: goals },
    },
    // Lecture and workshop slots follow the timetable: e.g. the 2-hour Cloud
    // Computing lecture is Lecture 1 (L1) and Lecture 2 (L2), its lab W1.
    progress: {
      [mod.algorithms.id]: {
        '1:L1': 'tested', '1:L2': 'revised', '1:W1': 'reviewed',
        '2:L1': 'reviewed', '2:L2': 'reviewed', '2:W1': 'attended',
        '3:L1': 'attended', '3:L2': 'attended',
        '4:L1': 'attended',
      },
      [mod.cloud.id]: {
        '1:L1': 'confident', '1:L2': 'tested', '1:W1': 'revised',
        '2:L1': 'reviewed', '2:L2': 'attended', '2:W1': 'skipped',
        '3:L1': 'attended', '3:L2': 'attended', '3:W1': 'attended',
      },
      [mod.distributed.id]: { '1:L1': 'revised', '1:W1': 'reviewed', '2:L1': 'attended', '3:L1': 'attended', '3:W1': 'attended' },
    },
  };
}

/** Replaces the active profile's data with the sample data set. */
export function loadSampleData() {
  replaceWorkspace(buildSampleData(), { label: 'Loaded sample data' });
}
