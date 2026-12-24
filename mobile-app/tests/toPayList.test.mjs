// Cath, 2026-12-24 (picked "One list, urgent first"): To-Pay's All list. Its one total must be
// the Bills, Debts and Loans totals added up, and nothing may be missing or counted twice.
// getOverdueItems uses the real date, so the days here are counted from today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPayList, dueWords } from '../src/toPayList.ts';
import { billSections } from '../src/billSections.ts';
import { debtSections } from '../src/debtSections.ts';
import { getOverdueItems } from '../src/overdue.ts';
import { tripItemsDue } from '../src/tripDue.ts';
import { defaultModel } from '../src/defaultModel.ts';

const now = new Date();
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const day = (n) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
const first = `${iso(now).slice(0, 7)}-01`;
const endISO = iso(new Date(now.getFullYear(), now.getMonth() + 1, 0));
const cyc = (id, due, amt, paid = '') => ({ id, dueDate: due, amountDue: amt, amountPaid: paid ? amt : '', paidDate: paid, notes: '' });
const bill = (id, cycles, extra = {}) => ({ id, name: id, category: 'Other', recurringType: 'onetime', dueDate: {}, priority: '', owner: 'shared', notes: '', cycles, ...extra });
const debt = (id, cycles, extra = {}) => ({ id, creditorOrPerson: id, category: '', recurringType: 'onetime', dueDate: {}, notes: '', owner: 'shared', cycles, ...extra });
const loan = (id, extra = {}) => ({ id, name: id, loanType: '', totalAmount: 1000, expectedPayment: 100, owner: 'shared', direction: 'borrowed', recurringType: 'onetime', dueDate: { date: day(2) }, actualPayments: [], ...extra });
const model = (over) => ({ ...defaultModel(), bills: [], debts: [], loans: [], travel: [], ...over });
const ids = (list, id) => (list.sections.find((s) => s.id === id)?.items || []).map((e) => e.itemId || e.id);

test('bills, debts, loans and trip items are together, the most urgent first', () => {
  const r = toPayList(model({
    bills: [bill('water', [cyc('1', day(3), 640)]), bill('old', [cyc('2', day(-2), 300)]), bill('someday', [cyc('3', '', 50)])],
    debts: [debt('lender', [cyc('4', day(-4), 9000)], { minPayment: 1500 })],
    loans: [loan('car', { expectedPayment: 4200, totalAmount: 90000 }), loan('lentout', { direction: 'lent' })],
    travel: [{ id: 't', name: 'BKK', checklist: [{ id: 'hotel', title: 'Hotel', cost: 2000, dueDate: day(1), checked: false }] }],
  }), now);
  assert.deepEqual(ids(r, 'late'), ['lender', 'old']);
  assert.deepEqual(ids(r, 'week'), ['hotel', 'car', 'water']);
  assert.deepEqual(ids(r, 'nodate'), ['someday']);
  const lender = r.sections[0].items[0];
  assert.equal(lender.amount, 1500); // the minimum, of the full amount
  assert.equal(lender.full, 9000);
  assert.equal(r.sections[0].total, 1800);
  assert.ok(!r.sections.some((s) => s.items.some((e) => e.id === 'lentout'))); // money lent isn't to pay
});

test('the one total is the Bills, Debts and Loans totals added up', () => {
  const m = model({
    bills: [bill('a', [cyc('1', day(-40), 100), cyc('2', day(-9), 100), cyc('3', day(40), 100)], { recurringType: 'monthly', dueDate: { day: '5' } }), bill('b', [cyc('4', endISO, 77.35)]), bill('r', [cyc('5', day(0), 500)], { regular: true })],
    debts: [debt('d', [cyc('6', day(0), 5000)], { minPayment: 1000 }), debt('n', [cyc('7', '', 3000)])],
    loans: [loan('l', { dueDate: { date: day(0) } })],
    travel: [{ id: 't', name: 'BKK', checklist: [{ id: 'h', title: 'Hotel', cost: 2000, dueDate: endISO, checked: false }] }],
  });
  const late = (k) => new Set(getOverdueItems(m).filter((o) => o.kind === k).map((o) => o.id));
  const r = toPayList(m, now);
  const bills = billSections(m, now, late('bill')).billsToPay + tripItemsDue(m).filter((d) => d.dueDate <= endISO).reduce((s, d) => s + d.amount, 0);
  const debts = debtSections(m, now, late('debt')).stillToPay;
  assert.equal(r.stillToPay, Math.round((bills + debts + 100) * 100) / 100);
  assert.equal(r.stillToPay, 200 + 77.35 + 500 + 2000 + 1000 + 100);
  assert.equal(r.leftCount, 6); // the debt with no date isn't due this month
  const two = r.sections[0].items.find((e) => e.id === 'a');
  assert.deepEqual([two.amount, two.months, two.owed], [100, 2, 200]); // two unpaid months: both count
});

test('a loan asks for what its page asks for, and every missed payment counts', () => {
  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const l = loan('car', { recurringType: 'monthly', totalAmount: 1200, expectedPayment: 100, dueDate: { day: '1', firstDate: iso(start) }, actualPayments: [{ id: 'p', date: iso(start), expected: 100, actual: 30 }] });
  const r = toPayList(model({ loans: [l] }), now);
  const e = r.sections.flatMap((s) => s.items)[0];
  assert.equal(e.amount, 70); // 30 already went toward it
  assert.equal(e.months, 2);
  assert.equal(r.stillToPay, 170);
  assert.equal(e.late, true);
  // Fully paid: gone from the list.
  const done = { ...l, actualPayments: [{ id: 'p', date: first, expected: 100, actual: 1200 }] };
  const after = toPayList(model({ loans: [done] }), now);
  assert.deepEqual(after.sections, []);
  assert.deepEqual(after.paid.map((p) => [p.id, p.amount, p.paidOff]), [['car', 1200, true]]);
});

test('paid this month adds up every payment made this month, and only this month', () => {
  const r = toPayList(model({
    bills: [bill('w', [cyc('0', day(-400), 5, day(-400)), cyc('1', first, 100, first), cyc('2', first, 40, first), cyc('3', day(35), 100)])],
    debts: [debt('done', [cyc('4', first, 900, first)], { finished: { on: first } })],
  }), now);
  assert.deepEqual(r.paid.map((p) => [p.id, p.amount]).sort(), [['done', 900], ['w', 140]]);
  assert.equal(r.paidTotal, 1040);
  assert.equal(r.stillToPay, 0);
  assert.equal(r.leftCount, 0);
  assert.ok(!r.sections.some((s) => s.items.some((e) => e.id === 'done'))); // fully paid: not due
});

test('a past due subscription is cancelled, so the list does not ask for it', () => {
  const r = toPayList(model({ bills: [bill('music', [cyc('1', day(-1), 299)], { recurringType: 'monthly', dueDate: { day: '1' }, isSubscription: true })] }), now);
  assert.equal(r.stillToPay, 0);
  assert.deepEqual(r.sections, []);
});

test('the words for when it is due', () => {
  const t = new Date(2026, 11, 24);
  assert.equal(dueWords(new Date(2026, 11, 24), false, t), 'Due today');
  assert.equal(dueWords(new Date(2026, 11, 25), false, t), 'Due tomorrow');
  assert.match(dueWords(new Date(2026, 11, 26), false, t), /^Due Sat, Dec 26/);
  assert.match(dueWords(new Date(2026, 11, 18), true, t), /^Was due Dec 18/);
  assert.equal(dueWords(null, false, t), 'No date set');
});
