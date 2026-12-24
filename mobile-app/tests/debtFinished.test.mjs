import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultModel } from '../src/defaultModel.ts';
import { markPaid, undoLastPayment, isCyclePaid, paysOffDebt, finishDebt, reopenDebt } from '../src/billPayments.ts';
import { computeMonthEvents } from '../src/balanceProjection.ts';
import { debtSections } from '../src/debtSections.ts';

// B-139 (Cath, 2026-12-24): "debt will be paid in full when the full amount is being paid. it
// only stays on repeat if we are only paying the monthly payment".
const BANK = { type: 'debit', accountId: 'a' };
const round = (id, dueDate, more = {}) => ({ id, dueDate, amountDue: 5000, amountPaid: '', paidDate: '', notes: '', ...more });
const debt = (more = {}) => ({ id: 'd', creditorOrPerson: 'Lender', category: '', recurringType: 'monthly', dueDate: { day: '20' }, notes: '', owner: 'shared', minPayment: 1000, cycles: [round('c1', '2026-12-20')], ...more });
const plain = (x) => JSON.parse(JSON.stringify(x));
const nothingDue = (d) => {
  const m = { ...defaultModel(), debts: [d] };
  for (const [y, mo] of [[2026, 11], [2027, 0], [2027, 1]]) {
    assert.deepEqual(Object.values(computeMonthEvents(m, y, mo)).flat().filter((e) => e.type === 'debt'), []);
  }
  assert.equal(debtSections(m, new Date('2027-01-05T12:00'), new Set()).sections.flatMap((s) => s.items).length, 0);
};

test('B-139: the full amount pays the debt off; the monthly amount does not', () => {
  assert.equal(paysOffDebt(debt(), 5000), 'yes');
  assert.equal(paysOffDebt(debt(), 1000), 'no');
  assert.equal(paysOffDebt(debt(), 4999.99), 'no');
  // Only one amount saved: the app can't tell.
  assert.equal(paysOffDebt(debt({ minPayment: '' }), 5000), 'unsure');
  // A one-time debt already ends by itself; another month still unpaid means it isn't over.
  assert.equal(paysOffDebt(debt({ recurringType: 'onetime' }), 5000), 'no');
  assert.equal(paysOffDebt(debt({ cycles: [round('c1', '2026-11-20'), round('c2', '2026-12-20')] }), 5000), 'no');
});

test('B-139: paid off: nothing is due afterwards, and the payment stays', () => {
  const d = markPaid(debt(), BANK, '2026-12-20', 5000, 0, { finish: true });
  assert.equal(d.cycles.length, 1);
  assert.equal(d.cycles[0].amountPaid, 5000);
  nothingDue(d);
});

test('B-139: Undo brings the debt back exactly, still repeating', () => {
  const before = debt();
  const { cycles, ...rest } = undoLastPayment(markPaid(before, BANK, '2026-12-20', 5000, 0, { finish: true }));
  const { cycles: was, ...restWas } = before;
  assert.deepEqual(plain(rest), restWas);
  assert.deepEqual(plain(cycles.map(({ paymentMethod, ...c }) => c)), was);
});

test('B-139: a late fee still owed keeps the debt open', () => {
  const d = markPaid(debt(), BANK, '2026-12-20', 5000, 200, { finish: true });
  assert.ok(d.cycles.some((c) => !isCyclePaid(c)));
  assert.equal(d.recurringType, 'monthly');
});

test('B-139: a debt that already came back (BillEase) can be finished, and brought back', () => {
  const back = markPaid(debt(), BANK, '2026-12-20', 5000);
  assert.equal(back.cycles.length, 2);
  const done = finishDebt(back, '2026-12-24');
  assert.equal(done.cycles.length, 1);
  nothingDue(done);
  assert.deepEqual(plain(reopenDebt(done)), plain(back));
  // Undo of that payment right after finishing: the debt is due again, once.
  const undone = undoLastPayment(done);
  assert.equal(undone.recurringType, 'monthly');
  assert.deepEqual(undone.cycles.map((c) => [c.dueDate, c.amountPaid]), [['2026-12-20', '']]);
});

test('B-139: "I still owe on this" right after paying it off: the next month is due', () => {
  const d = reopenDebt(markPaid(debt(), BANK, '2026-12-20', 5000, 0, { finish: true }));
  assert.equal(d.recurringType, 'monthly');
  assert.deepEqual(d.cycles.map((c) => [c.dueDate, c.amountDue, c.amountPaid]), [['2026-12-20', 5000, 5000], ['2027-01-20', 5000, '']]);
});
