import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { defaultModel } from '../src/defaultModel.ts';
import { getOverdueItems } from '../src/overdue.ts';
import { computeMonthEvents, computeMonthlyObligationsBaseline } from '../src/balanceProjection.ts';
import { leftToSpendAmount } from '../src/leftToSpendExtras.ts';
import { withEverythingDated } from '../src/calendarAll.ts';
import { highPriorityDue } from '../src/calmHome.ts';
import { markPaid } from '../src/billPayments.ts';
import * as S from '../src/subscriptions.ts';

// B-142 to B-145 (Cath, 2026-12-24: "check the logic behind the subscriptions").
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-24T10:00:00').getTime() });
const TODAY = '2026-12-24';
let n = 0;
const round = (dueDate, amountDue = 549, more = {}) => ({ id: `r${++n}`, dueDate, amountDue, amountPaid: '', paidDate: '', notes: '', ...more });
const paid = (dueDate, amt = 549, more = {}) => round(dueDate, amt, { amountPaid: amt, paidDate: dueDate, ...more });
const sub = (cycles, more = {}) => ({ id: 's', name: 'Netflix', category: '', recurringType: 'monthly', dueDate: { day: '5' }, priority: '', notes: '', owner: 'shared', isSubscription: true, subscriptionStatus: 'active', cycles, ...more });
const off = (cycles, more = {}) => sub(cycles, { subscriptionStatus: 'cancelled', cancelledOn: TODAY, ...more });
const model = (...bills) => ({ ...defaultModel(), bills });
const billsOn = (m, y, mo) => Object.entries(computeMonthEvents(m, y, mo)).flatMap(([d, evs]) => evs.filter((e) => e.type === 'bill' || e.type === 'debt').map((e) => [Number(d), e.amount]));

// ---- B-142: a cancelled subscription is not due any more ----
test('B-142: cancelled: nothing on the Calendar, Left to Spend, high priority or monthly expenses', () => {
  const m = model(off([paid('2026-12-05'), round('2027-01-05')], { priority: 'high' }));
  assert.deepEqual(billsOn(m, 2027, 0), []);
  assert.deepEqual(billsOn(m, 2027, 1), []);
  assert.equal(leftToSpendAmount(m, new Date(), new Date(2027, 0, 20)).lines.length, 0);
  assert.deepEqual(highPriorityDue(m, '2027-01-20'), []);
  assert.equal(computeMonthlyObligationsBaseline(m.bills), 0);
});
test('B-142: a cancelled one never turns overdue when its next date passes', () => {
  const m = model(off([paid('2026-11-05'), round('2026-12-05')], { cancelledOn: '2026-11-20' }));
  assert.deepEqual(getOverdueItems(m), []);
  assert.deepEqual(getOverdueItems(model(off([round('2026-12-05')], { cancelledOn: undefined }))), []);
});
// Cath, 2026-12-24: "cancelled should no longer count as money i owed since it is already cancelled."
test('B-142: nothing on a cancelled one is owed, also a month already past due', () => {
  const m = model(off([round('2026-12-05'), round('2027-01-05')]));
  assert.deepEqual(getOverdueItems(m), []);
  assert.equal(leftToSpendAmount(m, new Date(), new Date(2027, 0, 20)).lines.length, 0);
});
test('B-142: an active one, or a plain bill with an old status, still counts', () => {
  for (const b of [sub([round('2027-01-05')]), off([round('2027-01-05')], { isSubscription: false })]) assert.deepEqual(billsOn(model(b), 2027, 0), [[5, 549]]);
});
test('B-142: payments already made stay on the Calendar', () => {
  const m = model(off([paid('2026-12-05', 549, { paidAt: 1 })]));
  assert.equal(computeMonthEvents(m, 2026, 11)[5][0].amount, 549);
});
test('B-142: Restart is due on the next date, not for the months it was stopped', () => {
  const b = S.restartSubscription(off([paid('2026-08-05'), round('2026-09-05')], { cancelledOn: '2026-08-20' }), TODAY);
  assert.equal(b.subscriptionStatus, 'active');
  assert.equal(b.cancelledOn, undefined);
  assert.deepEqual(b.cycles.map((c) => c.dueDate), ['2026-08-05', '2027-01-05']);
  assert.deepEqual(getOverdueItems(model(b)), []);
  const same = [paid('2026-12-05'), round('2027-01-05')];
  assert.deepEqual(S.restartSubscription(off(same), TODAY).cycles, same);
  const late = S.restartSubscription(off([round('2026-08-05'), round('2026-09-05')], { cancelledOn: '2026-08-20' }), TODAY);
  assert.deepEqual(late.cycles.map((c) => c.dueDate), ['2027-01-05']);
  // Money already paid on a month is never lost, and the rest of that month isn't owed.
  const part = S.restartSubscription(off([round('2026-08-05', 549, { amountPaid: 200, paidDate: '2026-08-05' })], { cancelledOn: '2026-08-20' }), TODAY);
  assert.deepEqual(part.cycles.map((c) => [c.dueDate, c.amountDue, c.amountPaid]), [['2026-08-05', 200, 200], ['2027-01-05', 549, '']]);
  assert.deepEqual(getOverdueItems(model(part)), []);
});

// ---- B-147 (Cath, 2026-12-24): "past due subscriptions are cancelled subscriptions" ----
test('B-147: not paid on its due date: cancelled by itself the day after, and nothing is owed', () => {
  const b = sub([paid('2026-11-05'), round('2026-12-05')]);
  assert.equal(S.isCancelled(b), true);
  assert.equal(S.cancelledSince(b), '2026-12-05');
  assert.deepEqual(getOverdueItems(model(b)), []);
  assert.deepEqual(billsOn(model(b), 2027, 0), []);
  assert.equal(leftToSpendAmount(model(b), new Date(), new Date(2027, 0, 20)).lines.length, 0);
  assert.equal(S.isCancelled(sub([round(TODAY)]), TODAY), false); // the due date itself is still in time
  assert.equal(S.isCancelled(sub([round(TODAY)]), '2026-12-25'), true);
});
test('B-147: only subscriptions: a plain bill past due is still owed', () => {
  const b = sub([round('2026-12-05')], { isSubscription: false });
  assert.equal(S.isCancelled(b), false);
  assert.equal(getOverdueItems(model(b)).length, 1);
});
test('B-147: Renew, or logging the payment, brings it back', () => {
  const b = sub([round('2026-12-05')]);
  const renewed = S.restartSubscription(b, TODAY);
  assert.equal(S.isCancelled(renewed), false);
  assert.deepEqual(renewed.cycles.map((c) => c.dueDate), ['2027-01-05']);
  const logged = markPaid(b, undefined, '2026-12-05');
  assert.equal(S.isCancelled(logged), false);
  assert.deepEqual(logged.cycles.map((c) => [c.dueDate, c.amountPaid]), [['2026-12-05', 549], ['2027-01-05', '']]);
  // Also when it was cancelled by hand today with a month past due.
  assert.equal(S.isCancelled(S.restartSubscription(off([round('2026-12-05')]), TODAY)), false);
});

// ---- B-143: the monthly cost ----
test('B-143: every schedule is turned into its real cost a month', () => {
  const custom = (customFreq, more) => sub([round('2027-01-04', 100)], { recurringType: 'custom', customFreq, customStartDate: '2026-12-21', dueDate: { customFreq, customStartDate: '2026-12-21', ...more } , ...more });
  const r2 = (x) => Math.round(x * 100) / 100;
  assert.equal(S.monthlyCost(sub([round('2027-01-05')]), TODAY), 549);
  assert.equal(S.monthlyCost(sub([round('2027-03-05', 1200)], { recurringType: 'annual', dueDate: { month: 3, day: '5' } }), TODAY), 100);
  assert.equal(r2(S.monthlyCost(custom('weekly'), TODAY) * 12), 5200);
  assert.equal(r2(S.monthlyCost(custom('biweekly'), TODAY) * 12), 2600);
  assert.equal(r2(S.monthlyCost(custom('daily'), TODAY) * 12), 36500);
  assert.equal(r2(S.monthlyCost(custom('yearly'), TODAY) * 12), 100);
  assert.equal(S.monthlyCost(custom('monthly'), TODAY), 100);
  assert.equal(S.monthlyCost(custom('weekly', { customOccurrenceCount: 1 }), '2027-02-01'), 0);
  assert.equal(S.monthlyCost(sub([round('2027-01-05')], { recurringType: 'onetime', dueDate: { date: '2027-01-05' } }), TODAY), 0);
});
test('B-143: an unpaid part carried over is not a higher price', () => {
  const b = markPaid(sub([round('2026-12-05')]), undefined, '2026-12-05', 300);
  assert.equal(b.cycles[1].amountDue, 798);
  assert.equal(S.monthlyCost(b, TODAY), 549);
  assert.equal(S.priceWas(b), null);
});
test('B-143: price up compares with the price before, whatever was paid of it', () => {
  assert.equal(S.priceWas(sub([paid('2026-12-05'), round('2027-01-05', 619)])), 549);
  assert.equal(S.priceWas(sub([paid('2026-12-05'), round('2027-01-05', 499)])), null);
  assert.equal(S.priceWas(sub([round('2026-12-05', 549, { amountPaid: 619, paidDate: '2026-12-05' }), round('2027-01-05', 619)])), null);
  assert.equal(S.priceWas(sub([paid('2026-12-05', 100), round('2027-01-05', 1000)], { recurringType: 'annual', dueDate: { month: 1, day: '5' } })), null);
  // Two unpaid months: the newest price counts, also while the older month is still owed.
  const two = sub([paid('2026-10-05'), round('2026-11-05'), round('2026-12-28', 619)]);
  assert.equal(S.monthlyCost(two, TODAY), 619);
  assert.equal(S.priceWas(two), 549);
});

// ---- B-144: the renewal date and "cancel by" ----
test('B-144: the next renewal is never a date that has passed', () => {
  assert.equal(S.nextRenewal(sub([round('2026-11-05')]), TODAY), '2027-01-05');
  assert.equal(S.nextRenewal(sub([round('2026-11-05'), round('2027-01-05')]), TODAY), '2027-01-05');
  assert.equal(S.nextRenewal(sub([paid('2027-01-05'), round('2027-02-05')]), TODAY), '2027-02-05');
  assert.equal(S.nextRenewal(sub([paid('2026-12-05')], { recurringType: 'onetime', dueDate: { date: '2026-12-05' } }), TODAY), null);
});
test('B-144: cancel by is the day before a renewal that can still be stopped', () => {
  assert.equal(S.cancelByFor(sub([round('2026-11-05')]), TODAY), '2027-01-04');
  assert.equal(S.cancelByFor(sub([round('2026-12-24')], { dueDate: { day: '24' } }), TODAY), '2027-01-23');
  assert.equal(S.cancelByFor(sub([round('2026-12-25')], { dueDate: { day: '25' } }), TODAY), '2026-12-24');
});
test('B-144: a cancel-by day that has passed is over', () => {
  assert.equal(S.openCancelBy(sub([], { cancelBy: '2026-12-23' }), TODAY), null);
  assert.equal(S.openCancelBy(sub([], { cancelBy: TODAY }), TODAY), TODAY);
  assert.equal(S.openCancelBy(sub([], { cancelBy: TODAY, isSubscription: false }), TODAY), null);
  const m = model(sub([], { cancelBy: '2027-01-04', isSubscription: false }));
  assert.deepEqual(withEverythingDated({}, m, 2027, 0), {});
});

// ---- B-145: two unpaid months were counted twice ----
test('B-145: each month on the Calendar shows its own amount, not everything unpaid', () => {
  const b = sub([round('2026-11-05'), round('2027-01-05', 619)], { isSubscription: false });
  const m = model(b);
  assert.deepEqual(billsOn(m, 2026, 10), [[5, 549]]);
  assert.deepEqual(billsOn(m, 2027, 0), [[5, 619]]);
  assert.deepEqual(billsOn(m, 2027, 1), [[5, 619]]);
  assert.equal(leftToSpendAmount(m, new Date(), new Date(2027, 0, 20)).lines.reduce((s, l) => s + l.amount, 0), -(549 + 619));
});
test('B-145: the part carried over is owed once, not again every later month', () => {
  const m = model(sub([paid('2026-12-05', 300, { dueBefore: 549 }), round('2027-01-05', 798, { carriedIn: 249 })]));
  assert.deepEqual(billsOn(m, 2027, 0), [[5, 798]]);
  assert.deepEqual(billsOn(m, 2027, 1), [[5, 549]]);
});
test('B-145: the same for debts, with and without a minimum', () => {
  const debt = (more) => ({ id: 'd', creditorOrPerson: 'X', category: '', recurringType: 'monthly', dueDate: { day: '5' }, notes: '', owner: 'shared', cycles: [round('2026-11-05', 2000), round('2027-01-05', 2000)], ...more });
  const total = (d) => leftToSpendAmount({ ...defaultModel(), debts: [d] }, new Date(), new Date(2027, 0, 20)).lines.reduce((s, l) => s + l.amount, 0);
  assert.equal(total(debt()), -4000);
  assert.equal(total(debt({ minPayment: 500 })), -1000);
});
