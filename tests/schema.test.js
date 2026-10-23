import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_EVENT_TYPES, createDefaultState, normaliseEvent, normaliseState,
} from '../js/core/schema.js';

const supervisor = DEFAULT_EVENT_TYPES.find((type) => type.id === 'supervisor');
const typesOf = (state) => state.workspaces.profile_me.eventTypes;

/** A v5 document whose event types are `types` (the full built-in list unless given). */
function legacyState(types = DEFAULT_EVENT_TYPES.filter((type) => type.id !== 'supervisor')) {
  const state = createDefaultState();
  state.version = 5;
  state.workspaces.profile_me.eventTypes = types.map((type) => ({ ...type }));
  return state;
}

test('Supervisor Meeting is a built-in extracurricular type', () => {
  assert.deepEqual(supervisor, {
    id: 'supervisor', name: 'Supervisor Meeting', colour: '#7c3aed', group: 'extracurricular', builtIn: true,
  });
  assert.equal(createDefaultState().workspaces.profile_me.eventTypes.filter((type) => type.id === 'supervisor').length, 1);
});

test('v5 workspaces gain Supervisor Meeting once, keeping their other types', () => {
  const custom = { id: 'type_mine', name: 'Pottery', colour: '#112233', group: 'social', builtIn: false };
  const { state, dropped } = normaliseState(legacyState([...DEFAULT_EVENT_TYPES.filter((type) => type.id !== 'supervisor'), custom]));
  assert.equal(dropped, 0);
  const ids = typesOf(state).map((type) => type.id);
  assert.equal(ids.filter((id) => id === 'supervisor').length, 1);
  assert.ok(ids.includes('type_mine'));
  assert.equal(ids.length, DEFAULT_EVENT_TYPES.length + 1);
  assert.deepEqual(normaliseState(state).state, state);
});

test('a built-in type deleted from a v5 workspace is not brought back, and current data is left alone', () => {
  const withoutReading = legacyState(DEFAULT_EVENT_TYPES.filter((type) => !['supervisor', 'reading'].includes(type.id)));
  const ids = typesOf(normaliseState(withoutReading).state).map((type) => type.id);
  assert.ok(ids.includes('supervisor'));
  assert.ok(!ids.includes('reading'));

  const current = createDefaultState();
  current.workspaces.profile_me.eventTypes = current.workspaces.profile_me.eventTypes.filter((type) => type.id !== 'supervisor');
  assert.ok(!typesOf(normaliseState(current).state).some((type) => type.id === 'supervisor'));
});

test('a v5 custom type with the same name is not duplicated', () => {
  const own = { id: 'type_sup', name: ' supervisor meeting ', colour: '#112233', group: 'study', builtIn: false };
  const types = typesOf(normaliseState(legacyState([...DEFAULT_EVENT_TYPES.filter((type) => type.id !== 'supervisor'), own])).state);
  assert.equal(types.filter((type) => type.name.trim().toLowerCase() === 'supervisor meeting').length, 1);
  assert.ok(types.some((type) => type.id === 'type_sup'));
});

test('events keep the Supervisor Meeting type', () => {
  const event = normaliseEvent({
    title: 'Literature review discussion', typeId: 'supervisor', date: '2026-10-28', startTime: '15:00', endTime: '15:30',
    location: 'Microsoft Teams', recurrence: { freq: 'none' },
  });
  assert.equal(event.typeId, 'supervisor');
  assert.equal(event.location, 'Microsoft Teams');
});
