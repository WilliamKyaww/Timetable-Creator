// Profiles: separate workspaces (e.g. your own timetable and a friend's).
// Each profile has its own events, tasks, modules, notes, planner and term
// dates; settings such as theme and clock format are shared.

import { createDefaultWorkspace, nextAutoColour, normaliseProfile } from '../core/schema.js';
import { getData, getState, replaceWorkspace, updateData } from '../core/store.js';
import { isClass } from './events.js';

export const COPY_OPTIONS = [
  { id: 'none', label: 'An empty timetable' },
  { id: 'modules', label: 'The same modules and term dates' },
  { id: 'timetable', label: 'The same modules, term dates and classes' },
];

export function getProfiles() {
  return getState().profiles;
}

export function activeProfile() {
  const { profiles, activeProfileId } = getState();
  return profiles.find((profile) => profile.id === activeProfileId) || profiles[0];
}

export function profileInitial(profile) {
  return (profile?.name.trim()[0] || '?').toUpperCase();
}

export function nextProfileColour() {
  return nextAutoColour(getProfiles().map((profile) => profile.colour));
}

export function switchProfile(id) {
  if (id === getState().activeProfileId || !getProfiles().some((profile) => profile.id === id)) return;
  // Switching is navigation, not an edit, so it is not an undo step.
  updateData((data) => ({ ...data, activeProfileId: id }), { type: 'switch-profile', history: false });
}

/** Starting data for a new profile, optionally copied from the active one. */
function startingWorkspace(copy) {
  const workspace = createDefaultWorkspace();
  if (copy === 'none') return workspace;
  const source = getState();
  workspace.modules = source.modules;
  workspace.eventTypes = source.eventTypes;
  workspace.terms = source.terms;
  if (copy === 'timetable') {
    workspace.events = source.events
      .filter((event) => isClass(event, source))
      .map((event) => ({ ...event, recurrence: event.recurrence.freq === 'none' ? event.recurrence : { ...event.recurrence, exceptions: [] } }));
  }
  return workspace;
}

/** Creates a profile and switches to it. */
export function createProfile({ name, colour, copy = 'none' }) {
  const profile = normaliseProfile({ name, colour });
  const workspace = startingWorkspace(copy);
  updateData((data) => ({
    ...data,
    activeProfileId: profile.id,
    profiles: [...data.profiles, profile],
    workspaces: { ...data.workspaces, [profile.id]: workspace },
  }), { type: 'insert', collection: 'profiles', id: profile.id });
  return profile;
}

export function updateProfile(id, changes) {
  updateData((data) => ({
    ...data,
    profiles: data.profiles.map((profile) => (profile.id === id ? { ...profile, ...changes, id } : profile)),
  }), { collection: 'profiles', type: 'update', id });
}

/** Deletes a profile and all of its data. The last profile cannot be deleted. */
export function deleteProfile(id) {
  const { profiles } = getState();
  if (profiles.length <= 1) return false;
  updateData((data) => {
    const remaining = data.profiles.filter((profile) => profile.id !== id);
    const { [id]: _removed, ...workspaces } = data.workspaces;
    return {
      ...data,
      profiles: remaining,
      workspaces,
      activeProfileId: data.activeProfileId === id ? remaining[0].id : data.activeProfileId,
    };
  }, { type: 'remove', collection: 'profiles', id });
  return true;
}

/** A backup document containing just one profile, for sharing. */
export function profileBackup(id) {
  const data = getData();
  return {
    ...data,
    activeProfileId: id,
    profiles: data.profiles.filter((profile) => profile.id === id),
    workspaces: { [id]: data.workspaces[id] },
  };
}

function uniqueName(name, taken) {
  if (!taken.has(name)) return name;
  let index = 2;
  while (taken.has(`${name} (${index})`)) index += 1;
  return `${name} (${index})`;
}

const MERGED_COLLECTIONS = ['events', 'tasks', 'boards', 'modules', 'notes', 'eventTypes', 'terms'];

/**
 * Copies records from the imported document's active profile into the
 * current profile, skipping anything already present (matched by id), so
 * re-importing a file never duplicates or overwrites your edits.
 * Returns how many records of each kind were added.
 */
export function mergeIntoActiveProfile(imported) {
  const source = imported.workspaces[imported.activeProfileId];
  const current = getState();
  const added = {};
  const workspace = {};
  for (const key of MERGED_COLLECTIONS) {
    const existing = new Set(current[key].map((item) => item.id));
    const fresh = source[key].filter((item) => !existing.has(item.id));
    added[key] = fresh.length;
    workspace[key] = [...current[key], ...fresh];
  }
  // Board names are unique, so an imported board that shares a name gets "(2)".
  const boardNames = new Set(current.boards.map((board) => board.name));
  workspace.boards = workspace.boards.map((board) => {
    if (current.boards.includes(board)) return board;
    const name = uniqueName(board.name, boardNames);
    boardNames.add(name);
    return name === board.name ? board : { ...board, name };
  });
  workspace.planner = {
    dayNotes: { ...source.planner.dayNotes, ...current.planner.dayNotes },
    weekGoals: { ...source.planner.weekGoals, ...current.planner.weekGoals },
  };
  // Study progress you've already recorded wins over the file's.
  workspace.progress = { ...source.progress };
  for (const [moduleId, entries] of Object.entries(current.progress)) {
    workspace.progress[moduleId] = { ...source.progress[moduleId], ...entries };
  }
  replaceWorkspace(workspace, { label: 'Imported into profile' });
  return added;
}

/**
 * Adds every profile from an imported (already validated) document as new
 * profiles, keeping existing data. Switches to the first one added.
 */
export function addProfilesFrom(imported) {
  const taken = new Set(getProfiles().map((profile) => profile.name));
  const additions = imported.profiles.map((profile) => {
    const name = uniqueName(profile.name, taken);
    taken.add(name);
    const fresh = normaliseProfile({ name, colour: profile.colour });
    return { profile: fresh, workspace: imported.workspaces[profile.id] };
  });
  updateData((data) => ({
    ...data,
    activeProfileId: additions[0].profile.id,
    profiles: [...data.profiles, ...additions.map((entry) => entry.profile)],
    workspaces: {
      ...data.workspaces,
      ...Object.fromEntries(additions.map((entry) => [entry.profile.id, entry.workspace])),
    },
  }), { type: 'insert', collection: 'profiles', label: 'Imported profiles' });
  return additions.map((entry) => entry.profile);
}
