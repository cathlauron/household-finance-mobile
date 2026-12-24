import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepUnchanged } from '../src/keepUnchanged.ts';

const copy = (x) => JSON.parse(JSON.stringify(x));
const freeze = (x) => { if (x && typeof x === 'object') { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const home = () => freeze({
  bills: [{ id: 'b1', name: 'Rent', cycles: [{ id: 'c1', amountDue: 7000 }] }, { id: 'b2', name: 'Water', cycles: [] }],
  manualTransactions: [{ id: 't1', amount: 50 }, { id: 't2', amount: 60 }],
  settings: { swipe: true, tags: ['a', 'b'] },
  note: null,
});

test('the same household read again gives back the very same copy', () => {
  const a = home();
  assert.equal(keepUnchanged(a, freeze(copy(a))), a);
  // Saved fields that are undefined are dropped by the round trip: still the same.
  const b = { ...a, extra: undefined };
  assert.equal(keepUnchanged(b, copy(b)), b);
});

test('one changed row: only that row and what holds it are new', () => {
  const a = home();
  const next = copy(a);
  next.bills[0].cycles[0].amountDue = 7500;
  const out = keepUnchanged(a, freeze(next));
  assert.deepEqual(out, next);
  assert.notEqual(out.bills[0], a.bills[0]);
  assert.equal(out.bills[1], a.bills[1]);
  assert.equal(out.manualTransactions, a.manualTransactions);
  assert.equal(out.settings, a.settings);
});

test('a new row on top keeps every other row', () => {
  const a = home();
  const next = copy(a);
  next.manualTransactions.unshift({ id: 't0', amount: 5 });
  const out = keepUnchanged(a, freeze(next));
  assert.deepEqual(out, next);
  assert.equal(out.manualTransactions[1], a.manualTransactions[0]);
  assert.equal(out.manualTransactions[2], a.manualTransactions[1]);
});

test('whatever changes, the result always says exactly what the new copy says', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const val = (d) => {
    const k = rnd(d > 2 ? 5 : 8);
    if (k === 0) return null;
    if (k === 1) return rnd(3);
    if (k === 2) return 'x' + rnd(3);
    if (k === 3) return rnd(2) === 0;
    if (k === 4) return -0 + rnd(2);
    if (k < 7) return Object.fromEntries(Array.from({ length: rnd(4) }, () => ['k' + rnd(4), val(d + 1)]));
    return Array.from({ length: rnd(4) }, () => (rnd(2) ? { id: 'i' + rnd(3), v: val(d + 1) } : val(d + 1)));
  };
  for (let i = 0; i < 20000; i++) {
    const a = freeze(val(0));
    const b = freeze(val(0));
    const out = keepUnchanged(a, b);
    assert.deepEqual(out, b);
    assert.equal(JSON.stringify(out), JSON.stringify(b)); // syncing compares this text
  }
});

test('removed rows, reordered rows, and nothing before', () => {
  const a = home();
  const less = copy(a);
  less.bills.shift();
  delete less.note;
  assert.deepEqual(keepUnchanged(a, less), less);
  const turned = copy(a);
  turned.bills.reverse();
  const out = keepUnchanged(a, turned);
  assert.deepEqual(out, turned);
  assert.equal(out.bills[0], a.bills[1]);
  assert.equal(keepUnchanged(null, less), less);
});
