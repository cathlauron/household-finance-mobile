// B-150 (Cath, 2026-12-24: "bahay bebi should only be counted once", then "Every 2 weeks, never
// adds up"): a bill or debt can be set so missed ones never add up; only the latest one is owed.
// H-102: every 2 weeks and weekly ones show each of their dates in a month, not only the first.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { defaultModel } from '../src/defaultModel.ts';
import { currentCycle, isCyclePaid, markNotOwed, markPaid, putBackOwed, undoLastPayment, withMissed } from '../src/billPayments.ts';
import { computeLeftToSpend, computeMonthEvents, leftToSpendBreakdown } from '../src/balanceProjection.ts';
import { leftToSpendItems } from '../src/leftToSpendExtras.ts';
import { getOverdueItems } from '../src/overdue.ts';
import { toPayList } from '../src/toPayList.ts';

const at = (y, m, d) => mock.timers.setTime(new Date(y, m - 1, d, 10).getTime());
mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 25, 10) });
const BANK = { type: 'debit', accountId: 'a' };
const round = (id, dueDate, more = {}) => ({ id, dueDate, amountDue: 2300, amountPaid: '', paidDate: '', notes: '', ...more });
const bebi = (cycles = [round('oct', '2026-10-29')], more = {}) => ({ id: 'x', name: 'Bahay', creditorOrPerson: 'Bahay', category: '', recurringType: 'custom', customFreq: 'biweekly', customStartDate: '2026-10-29', dueDate: {}, priority: '', notes: '', owner: 'shared', oneAtATime: true, cycles, ...more });
const as = (kind, r) => ({ ...defaultModel(), bills: kind === 'bill' ? [r] : [], debts: kind === 'debt' ? [r] : [], loans: [] });
const open = (r) => withMissed(r).cycles.filter((c) => !isCyclePaid(c)).map((c) => c.dueDate);
const days = (m, y, mo) => Object.keys(computeMonthEvents(m, y, mo - 1)).map(Number);

test('B-150: only the latest one is owed, everywhere', () => {
  at(2026, 12, 25);
  for (const kind of ['bill', 'debt']) {
    const m = as(kind, bebi());
    assert.deepEqual(getOverdueItems(m).map((o) => [o.dueDate, o.amountOwed]), [['2026-12-24', 2300]]);
    const list = toPayList(m);
    assert.equal(list.stillToPay, 2300);
    assert.equal(list.sections[0].items[0].months, 1);
    assert.equal(leftToSpendBreakdown(m, computeLeftToSpend(m)).lines.reduce((s, l) => s + l.amount, 0), -2300);
    assert.equal(currentCycle(bebi()).dueDate, '2026-12-24');
    assert.deepEqual([days(m, 2026, 10), days(m, 2026, 11), days(m, 2026, 12), days(m, 2027, 1)], [[], [], [24], [7, 21]]);
  }
  // Switched off, all five are owed again: nothing was thrown away.
  assert.equal(getOverdueItems(as('bill', { ...bebi(), oneAtATime: undefined })).length, 5);
});

test('B-150: the next one takes the place of the one past due, never next to it', () => {
  at(2027, 1, 5);
  const m = as('bill', bebi());
  const total = (d) => leftToSpendItems(m, new Date(), new Date(2027, 0, d)).reduce((s, i) => s + i.amount, 0);
  assert.equal(total(6), -2300);
  assert.equal(total(10), -2300);
  assert.equal(total(22), -4600); // Jan 7 and Jan 21 are both still coming
  at(2027, 1, 7);
  assert.deepEqual(open(bebi()), ['2027-01-07']);
  assert.deepEqual(getOverdueItems(as('bill', bebi())), []); // due today, not past due
});

test('B-150: paying it clears the missed ones too, and Undo brings back one', () => {
  at(2026, 12, 25);
  const two = bebi([round('oct', '2026-10-29'), round('nov', '2026-11-12')]);
  for (const r of [bebi(), two]) {
    const paid = markPaid(r, BANK, '2026-12-25');
    assert.deepEqual(open(paid), ['2027-01-07']);
    assert.deepEqual(getOverdueItems(as('bill', paid)), []);
    assert.deepEqual(open(undoLastPayment(paid)), ['2026-12-24']);
  }
});

test('B-150: Not owed on it leaves only the next one coming, and Put back returns it', () => {
  at(2026, 12, 25);
  const off = markNotOwed(bebi(), '2026-12-24');
  assert.deepEqual(open(off), ['2027-01-07']);
  assert.deepEqual(open(putBackOwed(off, '2026-12-24')), ['2026-12-24']);
  // The four older ones marked one by one first (what Cath was told to do), then the switch.
  let four = { ...bebi(), oneAtATime: undefined };
  for (const d of ['2026-10-29', '2026-11-12', '2026-11-26', '2026-12-10']) four = markNotOwed(four, d);
  assert.deepEqual(getOverdueItems(as('bill', four)).map((o) => o.dueDate), ['2026-12-24']);
  assert.deepEqual(open({ ...four, oneAtATime: true }), ['2026-12-24']);
});

test('B-150: nothing changes when none was missed, or it does not repeat', () => {
  at(2026, 12, 25);
  for (const r of [bebi([round('jan', '2027-01-07')]), bebi([round('once', '2026-10-29')], { recurringType: 'onetime', dueDate: { date: '2026-10-29' } }), bebi([])]) assert.equal(withMissed(r), r);
});

test('H-102: every 2 weeks or weekly, each date of the month shows and counts', () => {
  at(2026, 12, 25);
  const r = { ...bebi([round('jan', '2027-01-07')]), oneAtATime: undefined };
  assert.deepEqual(days(as('bill', r), 2027, 1), [7, 21]);
  assert.equal(leftToSpendItems(as('bill', r), new Date(), new Date(2027, 0, 31)).reduce((s, i) => s + i.amount, 0), -4600);
  const paid = { ...r, cycles: [round('dec', '2026-12-10', { amountPaid: 2300, paidDate: '2026-12-10' }), round('d24', '2026-12-24')] };
  assert.deepEqual(days(as('bill', paid), 2026, 12), [24]);
  assert.deepEqual(days(as('bill', { ...r, customFreq: 'weekly', cycles: [round('a', '2027-01-07')] }), 2027, 1), [7, 14, 21, 28]);
});
