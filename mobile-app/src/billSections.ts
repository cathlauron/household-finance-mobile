import type { Bill, HouseholdModel } from './types';
import { currentCycle, isCyclePaid, openRounds, wasPaidThisMonth } from './billPayments';
import { isCancelled } from './subscriptions';
import { getNextDueDate } from './recurrence';
import { priorityRank } from './priority';

// Which bills go where on To-Pay, and what is still to pay on them. The Bills list and the All
// list both use this, so their amounts always agree. (Moved out of BillsScreen, 2026-12-24.)

const num = (v: unknown) => Number(v) || 0;
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// The amount of the cycle that's due next (paid cycles are history).
export function billAmount(bill: Bill): number {
  const c = currentCycle(bill);
  return c && typeof c.amountDue === 'number' ? c.amountDue : 0;
}

// When the bill is due next; null when there's no date (or it is paid with no next).
export function billDue(b: Bill): Date | null {
  const cur = currentCycle(b);
  if (cur?.dueDate && !isCyclePaid(cur)) return new Date(cur.dueDate + 'T00:00:00');
  return cur && isCyclePaid(cur) ? null : getNextDueDate(b.recurringType, b.dueDate);
}

// B-146: every unpaid month up to a day, not only the oldest.
export function billOwedUntil(b: Bill, untilISO: string, today?: string): { amount: number; months: number } {
  const rounds = openRounds(b, untilISO, today); // B-149: missed months too
  if (rounds.length <= 1) return { amount: billAmount(b), months: 1 };
  return { amount: rounds.reduce((sum, c) => sum + Math.max(0, num(c.amountDue) - num(c.amountPaid)), 0), months: rounds.length };
}

export type BillSections = {
  sections: { title: string; items: Bill[] }[];
  regulars: Bill[];
  paidThisMonth: Bill[];
  dueThisMonth: Bill[];
  billsToPay: number;
  regularDue: number;
};

export function billSections(model: Pick<HouseholdModel, 'bills'>, today: Date, overdueIds: Set<string>): BillSections {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const monthEnd = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  const daysUntil = (d: Date | null) => (d ? Math.round((d.getTime() - start.getTime()) / 86400000) : Infinity);
  // B-142: a cancelled subscription owes nothing, so it isn't listed here. It is on the
  // Subscriptions page under Cancelled, with its history and Renew.
  const bills = model.bills.filter((b) => !isCancelled(b)).sort((a, b) => {
    const da = billDue(a);
    const db = billDue(b);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    // Version 2.2 (canvas K3): on the same day, High priority comes first.
    return da.getTime() - db.getTime() || priorityRank(a.priority) - priorityRank(b.priority);
  });
  const late = (b: Bill) => overdueIds.has(b.id);
  const open = (b: Bill) => {
    const cur = currentCycle(b);
    return billDue(b) !== null || !cur || !isCyclePaid(cur);
  };
  // Cath, 2026-10-27 (canvas P2): regular payments (not bills) get their own section.
  const regulars = bills.filter((b) => b.regular);
  const onlyBills = bills.filter((b) => !b.regular);
  const unpaid = onlyBills.filter((b) => billDue(b) !== null);
  const dueThisMonth = bills.filter((b) => billDue(b) !== null && (late(b) || (billDue(b) as Date) <= monthEnd));
  const endISO = isoOf(monthEnd);
  const owed = (list: Bill[]) => list.reduce((sum, b) => sum + billOwedUntil(b, endISO, isoOf(start)).amount, 0);
  return {
    sections: [
      { title: 'Overdue', items: unpaid.filter(late) },
      { title: 'This week', items: unpaid.filter((b) => !late(b) && daysUntil(billDue(b)) <= 7) },
      { title: 'Later this month', items: unpaid.filter((b) => !late(b) && daysUntil(billDue(b)) > 7 && (billDue(b) as Date) <= monthEnd) },
      { title: 'Coming up', items: unpaid.filter((b) => !late(b) && (billDue(b) as Date) > monthEnd && daysUntil(billDue(b)) > 7) },
      // Version 2.1 fix: a bill saved without a due date used to be hidden. It shows here.
      { title: 'No due date', items: onlyBills.filter((b) => billDue(b) === null && open(b)) },
      { title: 'Regular payments', items: regulars.filter(open) },
    ],
    regulars,
    paidThisMonth: model.bills.filter((b) => wasPaidThisMonth(b, today)),
    dueThisMonth,
    billsToPay: owed(dueThisMonth),
    regularDue: owed(dueThisMonth.filter((b) => b.regular)),
  };
}
