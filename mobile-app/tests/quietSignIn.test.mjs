import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startQuietSignIn } from '../src/quietSignIn.ts';

// H-96 (Cath, 2026-12-03: her phone often didn't show what her partner added): a remembered
// account opens from the phone's copy, and the live link to the household only starts after a
// quiet sign-in. That sign-in was tried once; one failed try left the phone on an old copy,
// with its own changes unsent, for the rest of the session.

const flush = () => new Promise((r) => setTimeout(r, 0));
function fakeTimers() {
  const pending = [];
  return {
    pending,
    setTimer: (fn, ms) => {
      const t = { fn, ms };
      pending.push(t);
      return t;
    },
    clearTimer: (t) => {
      const i = pending.indexOf(t);
      if (i >= 0) pending.splice(i, 1);
    },
    runAll: () => pending.splice(0).forEach((t) => t.fn()),
  };
}

test('H-96: a failed first sign-in is tried again a minute later, until the live link starts', async () => {
  const timers = fakeTimers();
  const results = ['fail', 'fail', 'linked'];
  let tries = 0;
  const s = startQuietSignIn(async () => {
    tries++;
    if (results[tries - 1] === 'fail') throw new Error('network-request-failed');
    return 'linked';
  }, timers);
  await flush();
  assert.equal(tries, 1);
  assert.equal(timers.pending.length, 1, 'a try is waiting after the failed one');
  assert.equal(timers.pending[0].ms, 60_000);
  timers.runAll();
  await flush();
  assert.equal(tries, 2);
  timers.runAll();
  await flush();
  assert.equal(tries, 3);
  assert.equal(s.isDone(), true);
  assert.equal(timers.pending.length, 0, 'nothing more once linked');
});

test('H-96: coming back to the front tries again straight away (no wait for the minute)', async () => {
  const timers = fakeTimers();
  let tries = 0;
  const s = startQuietSignIn(async () => {
    tries++;
    if (tries === 1) throw new Error('offline');
    return 'linked';
  }, timers);
  await flush();
  s.kick();
  await flush();
  assert.equal(tries, 2);
  assert.equal(s.isDone(), true);
  assert.equal(timers.pending.length, 0, 'the waiting minute try is cancelled');
});

test('H-96: once linked, coming back to the front does not sign in again', async () => {
  const timers = fakeTimers();
  let tries = 0;
  const s = startQuietSignIn(async () => {
    tries++;
    return 'linked';
  }, timers);
  await flush();
  s.kick();
  s.kick();
  await flush();
  assert.equal(tries, 1);
});

test('H-96: a try already running is not started twice (double kick)', async () => {
  const timers = fakeTimers();
  let tries = 0;
  let release;
  const s = startQuietSignIn(() => {
    tries++;
    return new Promise((r) => (release = r));
  }, timers);
  await flush();
  s.kick();
  s.kick();
  await flush();
  assert.equal(tries, 1);
  release('linked');
  await flush();
  assert.equal(s.isDone(), true);
});

test('H-96: signed out from another phone (stop) ends the tries', async () => {
  const timers = fakeTimers();
  let tries = 0;
  const s = startQuietSignIn(async () => {
    tries++;
    return 'stop';
  }, timers);
  await flush();
  s.kick();
  await flush();
  assert.equal(tries, 1);
  assert.equal(timers.pending.length, 0);
});

test('H-96: logging out (stop) cancels a waiting try', async () => {
  const timers = fakeTimers();
  let tries = 0;
  const s = startQuietSignIn(async () => {
    tries++;
    throw new Error('offline');
  }, timers);
  await flush();
  assert.equal(timers.pending.length, 1);
  s.stop();
  assert.equal(timers.pending.length, 0);
  s.kick();
  await flush();
  assert.equal(tries, 1);
});
