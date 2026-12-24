// B-154 (Cath, 2026-12-24, card: "Show what's left"): a repeating debt with "Pay at least" goes
// down with every payment, until it is paid off.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { defaultModel } from '../src/defaultModel.ts';
import { currentCycle, debtOwed, markPaid, minimumDue, openRounds, paysOffDebt, reopenDebt, undoLastPayment } from '../src/billPayments.ts';
import { computeMonthEvents } from '../src/balanceProjection.ts';

mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 24, 10) });
const at = (y, m, d) => mock.timers.setTime(new Date(y, m - 1, d, 10).getTime());
const BANK = { type: 'debit', accountId: 'a' };
const round = (id, dueDate, more = {}) => ({ id, dueDate, amountDue: 4000, amountPaid: '', paidDate: '', notes: '', ...more });
const debt = (more = {}) => ({ id: 'd', creditorOrPerson: 'Tita', category: '', recurringType: 'monthly', dueDate: { day: '28' }, notes: '', owner: 'shared', minPayment: 1000, cycles: [round('c1', '2026-12-28')], ...more });
const plain = (x) => JSON.parse(JSON.stringify(x));
const pay = (d, amount, fee = 0) => markPaid(d, BANK, '2026-12-24', amount, fee, { finish: paysOffDebt(d, amount) === 'yes' });
const asks = (d) => { const c = currentCycle(d); return [c.dueDate, c.amountDue, minimumDue(d, c)]; };
const onCalendar = (d) => [[2026, 11], [2027, 0], [2027, 1], [2027, 2], [2027, 3], [2027, 4]].map(([y, m]) => Object.values(computeMonthEvents({ ...defaultModel(), debts: [d] }, y, m)).flat().filter((e) => e.type === 'debt').reduce((s, e) => s + e.amount, 0));

test('B-154: 4,000 paid 1,000 a month goes 3,000, 2,000, 1,000, then it is finished by itself', () => {
  let d = pay(debt(), 1000);
  assert.deepEqual(asks(d), ['2027-01-28', 3000, 1000]);
  assert.equal(debtOwed(d).full, 3000);
  d = pay(d, 1000);
  assert.deepEqual(asks(d), ['2027-02-28', 2000, 1000]);
  d = pay(d, 1000);
  assert.deepEqual(asks(d), ['2027-03-28', 1000, 1000]);
  assert.equal(paysOffDebt(d, 1000), 'yes');
  d = pay(d, 1000);
  assert.ok(d.finished);
  assert.equal(d.cycles.reduce((s, c) => s + c.amountPaid, 0), 4000);
  // "I still owe on this", then Undo.
  assert.equal(reopenDebt(d).recurringType, 'monthly');
  assert.deepEqual(asks(undoLastPayment(d)), ['2027-03-28', 1000, 1000]);
});

test('B-154: paying more, less, or with a late fee is always exactly what is left', () => {
  assert.deepEqual(asks(pay(debt(), 2500)), ['2027-01-28', 1500, 1000]);
  assert.deepEqual(asks(pay(debt(), 3400)), ['2027-01-28', 600, 600]);
  const short = pay(debt(), 400); // 600 of the minimum is still to pay next time
  assert.deepEqual(asks(short), ['2027-01-28', 3600, 1600]);
  assert.deepEqual(asks(pay(short, 1600)), ['2027-02-28', 2000, 1000]);
  assert.deepEqual(asks(pay(short, 400)), ['2027-02-28', 3200, 2200]);
  assert.deepEqual(asks(pay(debt(), 1000, 150)), ['2027-01-28', 3150, 1150]);
  const cents = pay(debt({ minPayment: 333.33, cycles: [round('c1', '2026-12-28', { amountDue: 1000.1 })] }), 333.33);
  assert.equal(currentCycle(cents).amountDue, 666.77);
});

test('B-154: Undo puts it back exactly, also when the next month was already waiting', () => {
  const before = debt();
  assert.deepEqual(plain(undoLastPayment(pay(before, 1000))), { ...plain(before), cycles: [{ ...before.cycles[0], paymentMethod: BANK }] });
  const two = debt({ cycles: [round('c1', '2026-11-28'), round('c2', '2026-12-28')] });
  const paid = markPaid(two, BANK, '2026-12-24', 700);
  assert.deepEqual([paid.cycles[1].amountDue, paid.cycles[1].carriedIn], [3300, 300]);
  const back = undoLastPayment(paid);
  assert.deepEqual([back.cycles[0].amountDue, back.cycles[1].amountDue, back.cycles[1].carriedIn], [4000, 4000, undefined]);
});

test('B-154: months missed after a payment never ask for more than is left', () => {
  const d = pay(debt(), 1000);
  at(2027, 6, 5);
  assert.equal(openRounds(d, '2027-06-30').length, 3);
  assert.equal(debtOwed(d).amount, 3000);
  const nearly = pay(debt(), 3400);
  assert.equal(openRounds(nearly, '2027-06-30').length, 1);
  assert.equal(debtOwed(nearly).amount, 600);
  at(2026, 12, 24);
});

test('B-154: the Calendar stops when the debt would be paid off', () => {
  assert.deepEqual(onCalendar(debt()), [1000, 1000, 1000, 1000, 0, 0]);
  assert.deepEqual(onCalendar(pay(debt(), 2500)), [0, 1000, 500, 0, 0, 0]);
});

test('B-154: everything else asks for the same as before', () => {
  // No "Pay at least", or one as big as the amount: the amount is a month of it, not the whole.
  for (const minPayment of ['', 4000]) assert.equal(currentCycle(pay(debt({ minPayment }), 1500)).amountDue, minPayment === '' ? 6500 : 6500);
  const bill = { id: 'b', name: 'Water', recurringType: 'monthly', dueDate: { day: '28' }, cycles: [round('c1', '2026-12-28')] };
  assert.equal(currentCycle(markPaid(bill, BANK, '2026-12-24', 4000)).amountDue, 4000);
  assert.deepEqual(onCalendar(debt({ minPayment: '' })), [4000, 4000, 4000, 4000, 4000, 4000]);
});
