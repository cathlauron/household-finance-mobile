import type { Bill, BillCycle } from './types';
import { isCyclePaid, nextOpenDueAfter } from './billPayments';
import { makeId } from './utils';
import { todayISO } from './dateUtils';

// The rules for subscriptions, in one place (Cath, 2026-12-24: "check the logic behind the
// subscriptions"). To-Pay, the Subscriptions page, the Subscription Audit, reminders, Home,
// the Calendar and Left to Spend all read them from here, so they can't disagree.

function num(v: unknown): number {
  return typeof v === 'number' && !isNaN(v) ? v : 0;
}
function shiftDay(iso: string, days: number): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// B-147 (Cath, 2026-12-24): "for those that are past due, it gets cancelled automatically as these
// subscriptions cancel it when no payment is made on the due date". Worked out from the dates
// each time, never saved, so both phones agree and logging the payment brings it straight back.
export function unpaidSince(bill: Bill, today: string = todayISO()): string | null {
  if (!bill.isSubscription) return null;
  const late = (bill.cycles || []).filter((c) => !!c.dueDate && c.dueDate < today && num(c.amountDue) > 0 && num(c.amountPaid) <= 0);
  return late.map((c) => c.dueDate).sort()[0] ?? null;
}
export function isCancelled(bill: Bill, today: string = todayISO()): boolean {
  return !!bill.isSubscription && (bill.subscriptionStatus === 'cancelled' || unpaidSince(bill, today) !== null);
}
export function cancelledSince(bill: Bill, today: string = todayISO()): string | null {
  return (bill.subscriptionStatus === 'cancelled' ? bill.cancelledOn : unpaidSince(bill, today)) ?? null;
}

// ---- What is still owed (B-142) ----
// Cath, 2026-12-24: "cancelled should no longer count as money i owed since it is already
// cancelled. it should show as cancelled where i could renew anytime if i want to". So nothing
// unpaid on a cancelled subscription is owed, whenever it was due. Its payments stay.
//
// The bill as "what is due" sees it. Only for reading what is due: never save this copy.
export function owedView(bill: Bill): Bill {
  if (!isCancelled(bill)) return bill;
  return { ...bill, recurringType: 'onetime', dueDate: {}, cycles: (bill.cycles || []).filter(isCyclePaid) };
}

// Renew: active again from the next renewal. Unpaid months from before are never owed again.
export function restartSubscription(bill: Bill, today: string = todayISO()): Bill {
  const active: Bill = { ...bill, subscriptionStatus: 'active', cancelledOn: undefined };
  const cycles = bill.cycles || [];
  const kept = cycles
    .filter((c) => isCyclePaid(c) || num(c.amountPaid) > 0 || c.dueDate >= today)
    // A month paid in part keeps what was paid; the rest is no longer owed.
    .map((c) => (!isCyclePaid(c) && num(c.amountPaid) > 0 ? { ...c, amountDue: num(c.amountPaid), dueBefore: c.dueBefore ?? num(c.amountDue) } : c));
  if (kept.some((c) => !isCyclePaid(c))) return { ...active, cycles: kept };
  const next = nextOpenDueAfter({ ...active, cycles: kept }, shiftDay(today, -1));
  if (!next) return active;
  const from = byNewest(bill)[0];
  return { ...active, cycles: [...kept, { id: makeId('cycle'), dueDate: next, amountDue: from ? priceOf(from) : '', amountPaid: '', paidDate: '', notes: '', paymentMethod: from?.paymentMethod }] };
}

// ---- The price (B-143) ----
// One round's own price: without what was carried over from an unpaid part or a late fee,
// and before a part payment lowered it.
function priceOf(c: BillCycle): number {
  return Math.max(0, Math.round(((c.dueBefore ?? num(c.amountDue)) - num(c.carriedIn)) * 100) / 100);
}
function byNewest(bill: Bill): BillCycle[] {
  return (bill.cycles || []).filter((c) => priceOf(c) > 0).sort((a, b) => ((a.dueDate || '') < (b.dueDate || '') ? 1 : -1));
}
export function currentPrice(bill: Bill): number {
  const newest = byNewest(bill)[0];
  return newest ? priceOf(newest) : 0;
}
// The price before, when the newest one is higher than it; null when it didn't go up.
export function priceWas(bill: Bill): number | null {
  const [newest, ...older] = byNewest(bill);
  if (!newest || isCyclePaid(newest)) return null;
  const last = older.find((c) => num(c.amountPaid) > 0);
  if (!last) return null;
  // A monthly plan changed to a yearly one costs more each time without a price rise.
  if (bill.recurringType === 'annual' && newest.dueDate < shiftDay(last.dueDate, 300)) return null;
  const was = Math.max(priceOf(last), num(last.amountPaid) - num(last.carriedIn));
  return priceOf(newest) > was ? was : null;
}

const A_YEAR: Record<string, number> = { daily: 365, weekly: 52, biweekly: 26, monthly: 12, yearly: 1 };
// How many times a year it is charged. 0: it doesn't repeat, or its last time has passed.
function timesAYear(bill: Bill, today: string): number {
  if (bill.recurringType === 'monthly') return 12;
  if (bill.recurringType === 'annual') return 1;
  if (bill.recurringType !== 'custom') return 0;
  if (!nextRenewal(bill, today)) return 0;
  return A_YEAR[customFreq(bill)] ?? 12;
}
function customFreq(bill: Bill): string {
  return bill.customFreq || (bill.dueDate as Record<string, string> | undefined)?.customFreq || 'monthly';
}
export function monthlyCost(bill: Bill, today: string = todayISO()): number {
  return (currentPrice(bill) * timesAYear(bill, today)) / 12;
}
// "a year", "a week"… for anything that isn't monthly, so its price isn't read as a month's.
export function everyLabel(bill: Bill): string {
  if (bill.recurringType === 'annual') return 'Yearly';
  if (bill.recurringType === 'onetime') return 'One time';
  if (bill.recurringType !== 'custom') return '';
  return { daily: 'Daily', weekly: 'Weekly', biweekly: 'Every 2 weeks', yearly: 'Yearly' }[customFreq(bill)] ?? '';
}

// ---- Renewal and "cancel by" (B-144) ----
// The next date it renews, today or later: the unpaid round waiting, else its schedule.
export function nextRenewal(bill: Bill, today: string = todayISO()): string | null {
  const waiting = (bill.cycles || []).filter((c) => !isCyclePaid(c) && c.dueDate >= today).map((c) => c.dueDate).sort();
  return waiting[0] ?? nextOpenDueAfter(bill, shiftDay(today, -1));
}
// The day before the next renewal that can still be stopped (today at the earliest).
export function cancelByFor(bill: Bill, today: string = todayISO()): string | null {
  let next = nextRenewal(bill, today);
  if (next === today) next = nextOpenDueAfter(bill, today);
  return next ? shiftDay(next, -1) : null;
}
// The "cancel by" day that was set, while it is still ahead (or today).
export function openCancelBy(bill: Bill, today: string = todayISO()): string | null {
  return bill.isSubscription && !isCancelled(bill, today) && bill.cancelBy && bill.cancelBy >= today ? bill.cancelBy : null;
}
