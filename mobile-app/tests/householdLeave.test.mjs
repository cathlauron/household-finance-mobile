import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideFromSnapshot, confirmAfterDenied } from '../src/householdLeave.ts';

// H-99 (Cath, 2026-12-08): her phone and Casimir's ended up in two different households
// without any clear warning; it looked like the data wasn't syncing.

const look = (o) => ({ exists: true, members: ['cath', 'cas'], fromCache: false, ...o });

test('H-99: an offline cache saying "no such household" does not unlink', () => {
  assert.equal(decideFromSnapshot(look({ exists: false, members: [], fromCache: true }), 'cath'), 'stay');
});
test('H-99: an old cached member list without me does not unlink', () => {
  assert.equal(decideFromSnapshot(look({ members: ['cas'], fromCache: true }), 'cath'), 'stay');
});
test('H-99: a cached list with only me does not dissolve (or delete) the household', () => {
  assert.equal(decideFromSnapshot(look({ members: ['cath'], fromCache: true }), 'cath'), 'stay');
});
test('the server saying so still works: deleted, removed, last one left', () => {
  assert.equal(decideFromSnapshot(look({ exists: false, members: [] }), 'cath'), 'dissolved');
  assert.equal(decideFromSnapshot(look({ members: ['cas'] }), 'cath'), 'removed');
  assert.equal(decideFromSnapshot(look({ members: ['cath'] }), 'cath'), 'alone');
  assert.equal(decideFromSnapshot(look(), 'cath'), 'stay');
});

const denied = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });

test('H-99: "permission denied" while the sign-in token can\'t be refreshed (offline) keeps the phone linked', async () => {
  const r = await confirmAfterDenied({
    myUid: () => 'cath',
    refreshToken: async () => { throw new Error('auth/network-request-failed'); },
    readFromServer: async () => { throw denied(); },
  });
  assert.equal(r, 'stay');
});
test('H-99: "permission denied" before signing in keeps the phone linked', async () => {
  const r = await confirmAfterDenied({ myUid: () => null, refreshToken: async () => {}, readFromServer: async () => { throw denied(); } });
  assert.equal(r, 'stay');
});
test('H-99: a passing "permission denied" where the server then says I am a member keeps the phone linked', async () => {
  const r = await confirmAfterDenied({ myUid: () => 'cath', refreshToken: async () => {}, readFromServer: async () => ({ exists: true, members: ['cath', 'cas'] }) });
  assert.equal(r, 'stay');
});
test('H-99: a server read that fails for another reason (unavailable) keeps the phone linked', async () => {
  const r = await confirmAfterDenied({
    myUid: () => 'cath',
    refreshToken: async () => {},
    readFromServer: async () => { throw Object.assign(new Error('offline'), { code: 'unavailable' }); },
  });
  assert.equal(r, 'stay');
});
test('really removed: denied again with a fresh token, from the server', async () => {
  const r = await confirmAfterDenied({ myUid: () => 'cath', refreshToken: async () => {}, readFromServer: async () => { throw denied(); } });
  assert.equal(r, 'removed');
});
