// B-149 (Cath, 2026-12-24: "Yes, count every missed month"): a repeating bill or debt left unpaid
// for several months only ever owed one of them, because the next month was only added by paying.
// The clock is stopped on Dec 24, so every month below is exact.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { defaultModel } from '../src/defaultModel.ts';
import { debtOwed, isCyclePaid, markNotOwed, markPaid, putBackOwed, reopenDebt, finishDebt, undoLastPayment, withMissed } from '../src/billPayments.ts';
import { computeLeftToSpend, computeMonthEvents, leftToSpendBreakdown } from '../src/balanceProjection.ts';
import { getOverdueItems } from '../src/overdue.ts';
import { toPayList } from '../src/toPayList.ts';
import { billSections } from '../src/billSections.ts';
import { debtSections } from '../src/debtSections.ts';
import { mergeHouseholds } from '../src/merge3.ts';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 24, 10) });
const BANK = { type: 'debit', accountId: 'a' };
const round = (id, dueDate, amountDue = 2300, more = {}) => ({ id, dueDate, amountDue, amountPaid: '', paidDate: '', notes: '', ...more });
const rec = (cycles, more = {}) => ({ id: 'x', name: 'House', creditorOrPerson: 'House', category: '', recurringType: 'monthly', dueDate: { day: '29' }, priority: '', notes: '', owner: 'shared', cycles, ...more });
const bills = (...list) => ({ ...defaultModel(), bills: list, debts: [], loans: [] });
const debts = (...list) => ({ ...defaultModel(), bills: [], debts: list, loans: [] });
const open = (r) => withMissed(r).cycles.filter((c) => !isCyclePaid(c)).map((c) => c.dueDate);
const late = (m) => getOverdueItems(m).map((o) => [o.dueDate, o.amountOwed]);
const line = (m, label) => leftToSpendBreakdown(m, computeLeftToSpend(m)).lines.find((l) => l.label === label)?.amount ?? 0;
const oct = () => rec([round('oct', '2026-10-29')]);

test('B-149: every missed month and the coming one are owed, for a bill and for a debt', () => {
  for (const [m, kind] of [[bills(oct()), 'bill'], [debts(oct()), 'debt']]) {
    assert.deepEqual(late(m), [['2026-10-29', 2300], ['2026-11-29', 2300]]);
    const list = toPayList(m);
    const row = list.sections[0].items[0];
    assert.deepEqual([row.kind, row.months, row.owed, row.amount], [kind, 3, 6900, 2300]);
    assert.equal(list.stillToPay, 6900);
    assert.equal(line(m, 'Past due'), -4600);
    assert.equal(line(m, kind === 'bill' ? 'Bills' : 'Debts'), -2300);
  }
  const ids = new Set(['x']);
  assert.equal(billSections(bills(oct()), new Date(), ids).billsToPay, 6900);
  const d = debtSections(debts(oct()), new Date(), ids);
  assert.deepEqual([d.stillToPay, d.stillToPayFull], [6900, 6900]);
});

test('B-149: nothing is saved by looking, and nothing changes when nothing was missed', () => {
  const b = oct();
  const before = JSON.stringify(b);
  withMissed(b);
  assert.equal(JSON.stringify(b), before);
  for (const r of [
    rec([round('dec', '2026-12-29')]),
    rec([round('today', '2026-12-24')], { dueDate: { day: '24' } }),
    rec([round('once', '2026-10-29')], { recurringType: 'onetime', dueDate: { date: '2026-10-29' } }),
    rec([round('none', '')], { dueDate: {} }),
    rec([round('zero', '2026-10-29', '')]),
    rec([round('sub', '2026-10-29')], { isSubscription: true }), // B-147: past due = cancelled
    rec([round('paid', '2026-10-29', 2300, { amountPaid: 2300, paidDate: '2026-10-29' })]),
    rec([]),
  ]) assert.equal(withMissed(r), r);
});

test('B-149: the due day changed since: one per month, on the new day', () => {
  assert.deepEqual(open(rec([round('oct', '2026-10-29')], { dueDate: { day: '24' } })), ['2026-10-29', '2026-11-24', '2026-12-24']);
  assert.deepEqual(open(rec([round('nov', '2026-11-05')], { dueDate: { day: '24' } })), ['2026-11-05', '2026-12-24']);
  assert.deepEqual(open(markPaid(rec([round('nov', '2026-11-05')], { dueDate: { day: '24' } }), BANK, '2026-12-24')), ['2026-12-24']);
});

test('B-149: month ends, yearly, weekly and a set number of times', () => {
  assert.deepEqual(open(rec([round('a', '2026-09-30')], { dueDate: { day: '31' } })), ['2026-09-30', '2026-10-31', '2026-11-30', '2026-12-31']);
  assert.deepEqual(open(rec([round('a', '2024-12-10')], { recurringType: 'annual', dueDate: { month: 12, day: '10' } })), ['2024-12-10', '2025-12-10', '2026-12-10', '2027-12-10']);
  const weekly = { recurringType: 'custom', dueDate: {}, customFreq: 'weekly', customStartDate: '2026-12-01' };
  assert.deepEqual(open(rec([round('a', '2026-12-08')], weekly)), ['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
  assert.deepEqual(open(rec([round('a', '2026-12-08')], { ...weekly, customOccurrenceCount: 3 })), ['2026-12-08', '2026-12-15']);
});

test('B-149: a debt with "Pay at least" owes one minimum a month, never more than the whole debt', () => {
  const d = rec([round('oct', '2026-10-29', 9000)], { minPayment: 1500 });
  assert.deepEqual(debtOwed(d), { amount: 4500, full: 9000, isMinimum: true, now: 1500, months: 3 });
  assert.deepEqual(late(debts(d)).map((x) => x[1]), [1500, 1500]);
  assert.equal(toPayList(debts(d)).stillToPay, 4500);
  const small = rec([round('oct', '2026-10-29', 2500)], { minPayment: 1000 });
  assert.equal(debtOwed(small).amount, 2500);
  assert.equal(line(debts(small), 'Past due') + line(debts(small), 'Debts'), -2500);
});

test('B-149: paying the oldest leaves the later ones, and Undo brings it back', () => {
  let b = markPaid(oct(), BANK, '2026-12-24');
  assert.deepEqual(open(b), ['2026-11-29', '2026-12-29']);
  assert.deepEqual(open(undoLastPayment(b)), ['2026-10-29', '2026-11-29', '2026-12-29']);
  b = markPaid(b, BANK, '2026-12-24');
  assert.deepEqual(open(b), ['2026-12-29']);
  b = markPaid(b, BANK, '2026-12-24');
  assert.deepEqual(open(b), ['2027-01-29']);
  assert.equal(toPayList(bills(b)).stillToPay, 0);
});

test('B-149: a part payment is taken off once, not once a month', () => {
  const b = markPaid(oct(), BANK, '2026-12-24', 1000);
  assert.equal(toPayList(bills(b)).stillToPay, 5900);
  assert.equal(line(bills(b), 'Past due') + line(bills(b), 'Bills'), -5900);
});

test('B-149: a debt marked fully paid off owes no missed months, and gets them back', () => {
  const d = markPaid(oct(), BANK, '2026-12-24');
  const done = finishDebt(d, '2026-12-24');
  assert.deepEqual(open(done), []);
  assert.deepEqual(open(reopenDebt(done)), ['2026-11-29', '2026-12-29']);
});

test('B-149: Not owed takes one month off everywhere, and Put back returns it', () => {
  for (const month of ['2026-10-29', '2026-11-29']) {
    const other = month === '2026-10-29' ? '2026-11-29' : '2026-10-29';
    const b = markNotOwed(oct(), month);
    assert.deepEqual(open(b), [other, '2026-12-29']);
    assert.deepEqual(late(bills(b)), [[other, 2300]]);
    assert.equal(toPayList(bills(b)).stillToPay, 4600);
    assert.equal(line(bills(b), 'Past due'), -2300);
    const day = computeMonthEvents(bills(b), 2026, Number(month.slice(5, 7)) - 1)[29] || [];
    assert.deepEqual(day, []);
    assert.deepEqual(open(putBackOwed(b, month)), ['2026-10-29', '2026-11-29', '2026-12-29']);
    assert.equal(toPayList(bills(putBackOwed(b, month))).stillToPay, 6900);
  }
  const none = markNotOwed(markNotOwed(oct(), '2026-10-29'), '2026-11-29');
  assert.deepEqual(open(none), ['2026-12-29']);
  assert.deepEqual(late(bills(none)), []);
  assert.deepEqual(open(markPaid(none, BANK, '2026-12-24')), ['2027-01-29']);
  // A month still coming, or one that isn't unpaid, is left alone.
  const b = oct();
  assert.equal(markNotOwed(b, '2026-12-29'), b);
  assert.equal(markNotOwed(b, '2026-09-29'), b);
});

test('B-149: paying never brings a Not owed month back', () => {
  const b = markPaid(markNotOwed(oct(), '2026-11-29'), BANK, '2026-12-24');
  assert.deepEqual(open(b), ['2026-12-29']);
  assert.deepEqual(open(undoLastPayment(b)), ['2026-10-29', '2026-12-29']);
});

test('B-149: a Not owed month stays off after its due day is moved', () => {
  const b = markNotOwed(rec([round('oct', '2026-10-29')], { dueDate: { day: '24' } }), '2026-10-29');
  assert.deepEqual(computeMonthEvents(bills(b), 2026, 9)[24], undefined);
  const both = rec([round('oct', '2026-10-29'), round('nov', '2026-11-29')], { dueDate: { day: '24' } });
  assert.deepEqual(open(markNotOwed(both, '2026-11-29')), ['2026-10-29', '2026-12-24']);
});

test('B-149: two phones marking different months, or the same one, agree', () => {
  const base = bills(oct());
  const mine = bills(markNotOwed(oct(), '2026-10-29'));
  for (const month of ['2026-11-29', '2026-10-29']) {
    const theirs = bills(markNotOwed(oct(), month));
    const both = mergeHouseholds(base, mine, theirs);
    assert.deepEqual(open(both.bills[0]), month === '2026-11-29' ? ['2026-12-29'] : ['2026-11-29', '2026-12-29']);
  }
});

test('B-149: a month whose round was moved to another day never shares its id', () => {
  const paid = markPaid(oct(), BANK, '2026-10-29');
  const moved = { ...paid, cycles: paid.cycles.map((c) => (c.dueDate === '2026-11-29' ? { ...c, dueDate: '2026-11-02' } : c)), dueDate: { day: '29' } };
  const next = { ...moved, recurringType: 'custom', customFreq: 'weekly', customStartDate: '2026-11-01' };
  for (const r of [withMissed(moved), withMissed(next), markPaid(next, BANK, '2026-12-24')]) {
    const ids = r.cycles.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length);
  }
});
