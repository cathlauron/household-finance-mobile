import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultModel } from '../src/defaultModel.ts';
import { currentCycle, markPaid, undoLastPayment, isCyclePaid } from '../src/billPayments.ts';
import { getOverdueItems } from '../src/overdue.ts';

// B-138 (Cath, 2026-12-24: "even though we have already paid something in full, it is still
// there"): with two unpaid months, Pay always took the newest one, so the older month stayed
// past due however many times it was paid.
const BANK = { type: 'debit', accountId: 'a' };
const round = (id, dueDate, amountDue = 2300, more = {}) => ({ id, dueDate, amountDue, amountPaid: '', paidDate: '', notes: '', ...more });
const bill = (cycles, more = {}) => ({ id: 'b', name: 'House', category: '', recurringType: 'monthly', dueDate: { day: '24' }, notes: '', owner: 'shared', cycles, ...more });
const twoMonths = (more) => bill([round('old', '2026-10-29'), round('new', '2026-12-24')], more);
const open = (r) => r.cycles.filter((c) => !isCyclePaid(c)).map((c) => c.dueDate);

test('B-138: Pay clears the oldest unpaid month first, then the next one', () => {
  let b = twoMonths();
  assert.equal(currentCycle(b).id, 'old');
  b = markPaid(b, BANK, '2026-12-24');
  assert.deepEqual(open(b), ['2026-12-24']); // no extra month queued
  assert.equal(b.cycles.length, 2);
  const overdue = getOverdueItems({ ...defaultModel(), bills: [b] }).filter((o) => o.dueDate === '2026-10-29');
  assert.deepEqual(overdue, []);
  b = markPaid(b, BANK, '2026-12-24');
  assert.deepEqual(open(b), ['2027-01-24']);
});

test('B-138: the same for a debt, whatever order its months are saved in', () => {
  const d = { id: 'd', creditorOrPerson: 'X', category: '', recurringType: 'monthly', dueDate: { day: '24' }, notes: '', owner: 'shared', cycles: [round('new', '2026-12-24'), round('old', '2026-10-29')] };
  assert.equal(currentCycle(d).id, 'old');
  assert.deepEqual(open(markPaid(d, BANK, '2026-12-24')), ['2026-12-24']);
});

test('B-138: paying part of the older month moves the rest to the month already waiting', () => {
  const b = markPaid(twoMonths(), BANK, '2026-12-24', 1000);
  const next = currentCycle(b);
  assert.equal(next.id, 'new');
  assert.equal(next.amountDue, 3600);
  assert.equal(next.carriedIn, 1300);
  assert.equal(b.cycles.length, 2);
});

test('B-138: Undo puts back exactly what was there, never removing the month already waiting', () => {
  for (const amount of [undefined, 1000]) {
    const before = twoMonths();
    const after = undoLastPayment(markPaid(before, BANK, '2026-12-24', amount));
    assert.deepEqual(JSON.parse(JSON.stringify(after.cycles.map(({ paymentMethod, ...c }) => c))), before.cycles);
  }
  const oneTime = twoMonths({ recurringType: 'onetime', dueDate: { date: '2026-12-24' } });
  assert.deepEqual(open(undoLastPayment(markPaid(oneTime, BANK, '2026-12-24'))), ['2026-10-29', '2026-12-24']);
});

test('B-138: Undo takes back the payment logged last, also when it was for the older month', () => {
  const b = bill([round('old', '2026-10-29'), round('new', '2026-12-24', 2300, { amountPaid: 2300, paidDate: '2026-12-24', paidAt: Date.now() - 60000 }), round('jan', '2027-01-24')]);
  const paid = markPaid(b, BANK, '2026-12-24');
  assert.deepEqual(open(paid), ['2027-01-24']);
  assert.deepEqual(open(undoLastPayment(paid)), ['2026-10-29', '2027-01-24']);
});

test('B-138: an old month with no amount never blocks the one that has an amount', () => {
  const b = bill([round('blank', '2026-10-29', ''), round('new', '2026-12-24')]);
  assert.equal(currentCycle(b).id, 'new');
});

test('B-138: nothing changes for a bill with one unpaid month', () => {
  const b = markPaid(bill([round('new', '2026-12-24')]), BANK, '2026-12-24');
  assert.deepEqual(open(b), ['2027-01-24']);
  assert.deepEqual(open(undoLastPayment(b)), ['2026-12-24']);
});
