import type { HouseholdModel, Loan } from './types';
import { billAmount, billDue, billOwedUntil, billSections } from './billSections';
import { debtAmount, debtDue, debtSections } from './debtSections';
import { debtShownAmount } from './billPayments';
import { loanOutstandingBalance } from './balanceProjection';
import { loanCoverage, loanNextDueDate, loanScheduledDates, isTrackedLoan } from './loanSchedule';
import { getOverdueItems } from './overdue';
import { priorityRank } from './priority';
import { tripItemsDue } from './tripDue';
import { dateText } from './dateUtils';

// Cath, 2026-12-24 (picked "One list, urgent first", mockup to-pay-cleaner B): To-Pay opens on
// one list with the bills, debts, borrowed loans and trip items together, the most urgent
// first, with one total. Every amount comes from the same place the Bills, Debts and Loans
// lists use, so the one total is always their totals added up.
//
// Money lent is not something to pay, so it stays on Loans only.

export type ToPayKind = 'bill' | 'debt' | 'loan' | 'plan';

export type ToPayEntry = {
  key: string;
  kind: ToPayKind;
  id: string; // the bill, debt or loan (for a trip item: the trip)
  itemId?: string; // trip items only
  title: string;
  kindLabel: string; // "Bill", "Debt", "Loan", "Regular", or the trip's name
  regular?: boolean;
  due: Date | null;
  late: boolean;
  amount: number; // what Pay asks for: the oldest unpaid one (a debt: its minimum)
  full?: number; // a debt shown at its minimum: all of it
  months: number; // unpaid months up to the end of this month
  owed: number; // all of those together (0 = nothing due this month)
  priority?: 'high' | 'medium' | 'low' | '';
  addedBy?: string;
};

export type ToPayPaid = { key: string; kind: ToPayKind; id: string; title: string; amount: number; on: string; regular?: boolean; paidOff?: boolean; by?: string };

export type ToPaySection = { id: 'late' | 'week' | 'month' | 'later' | 'nodate'; title: string; total: number; items: ToPayEntry[] };

export type ToPayList = {
  sections: ToPaySection[];
  paid: ToPayPaid[];
  stillToPay: number;
  paidTotal: number;
  leftCount: number;
};

const num = (v: unknown) => (typeof v === 'number' && !isNaN(v) ? v : 0);
const cents = (n: number) => Math.round(n * 100) / 100;
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// What a borrowed loan asks for now (the same amount its own page's button shows), and every
// payment not made yet up to a day. null = nothing left to pay.
export function loanToPay(loan: Loan, today: Date, untilISO: string, lateDue?: string): { due: Date | null; amount: number; months: number; owed: number } | null {
  const left = cents(loanOutstandingBalance(loan));
  if (left <= 0) return null;
  const todayISO = isoOf(today);
  const each = num(loan.expectedPayment);
  const cov = loanCoverage(loan, todayISO);
  const now = cov.leftForNext > 0 ? cov.leftForNext : each;
  const amount = each > 0 ? Math.min(now, left) : left;
  const due = lateDue ? new Date(lateDue + 'T00:00:00') : loanNextDueDate(loan, today);
  if (!due || isoOf(due) > untilISO) return { due, amount, months: 1, owed: 0 };
  if (!isTrackedLoan(loan) || each <= 0) return { due, amount, months: 1, owed: amount };
  const months = Math.max(1, loanScheduledDates(loan, untilISO).filter((d) => !cov.covered[d]).length);
  return { due, amount, months, owed: Math.min(left, cents(each * months - cov.paidTowardNext)) };
}

const KIND_ORDER: Record<ToPayKind, number> = { bill: 0, debt: 1, loan: 2, plan: 3 };

export function toPayList(model: HouseholdModel, today: Date = new Date()): ToPayList {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const monthEnd = new Date(start.getFullYear(), start.getMonth() + 1, 0);
  const endISO = isoOf(monthEnd);
  const ym = isoOf(start).slice(0, 7);
  const overdue = getOverdueItems(model);
  const lateIds = (kind: string) => new Set(overdue.filter((o) => o.kind === kind).map((o) => o.id));
  const lateBills = lateIds('bill');
  const lateDebts = lateIds('debt');

  const entries: ToPayEntry[] = [];
  const bills = billSections(model, start, lateBills);
  const billsDue = new Set(bills.dueThisMonth.map((b) => b.id));
  for (const b of bills.sections.flatMap((s) => s.items)) {
    const dueNow = billsDue.has(b.id);
    const owed = billOwedUntil(b, endISO);
    entries.push({
      key: `bill:${b.id}`, kind: 'bill', id: b.id, title: b.name || (b.regular ? 'Untitled payment' : 'Untitled bill'), kindLabel: b.regular ? 'Regular' : 'Bill', regular: !!b.regular,
      due: billDue(b), late: lateBills.has(b.id), amount: billAmount(b), months: dueNow ? owed.months : 1, owed: dueNow ? owed.amount : 0, priority: b.priority, addedBy: b.addedBy,
    });
  }
  for (const d of debtSections(model, start, lateDebts).sections.flatMap((s) => s.items)) {
    const shown = debtShownAmount(d);
    const due = debtDue(d);
    const late = lateDebts.has(d.id);
    const months = shown.isMinimum ? 1 : Math.max(1, (d.cycles || []).filter((c) => num(c.amountDue) - num(c.amountPaid) > 0).length);
    entries.push({
      key: `debt:${d.id}`, kind: 'debt', id: d.id, title: d.creditorOrPerson || 'Debt', kindLabel: 'Debt',
      due, late, amount: shown.isMinimum ? shown.amount : debtAmount(d), full: shown.isMinimum ? shown.full : undefined, months, owed: due && (late || due <= monthEnd) ? shown.amount : 0, priority: d.priority, addedBy: d.addedBy,
    });
  }
  for (const l of model.loans || []) {
    if (l.direction === 'lent') continue;
    const late = overdue.find((o) => o.kind === 'loan' && o.id === l.id);
    const p = loanToPay(l, start, endISO, late?.dueDate);
    if (!p) continue;
    entries.push({ key: `loan:${l.id}`, kind: 'loan', id: l.id, title: l.name || 'Untitled loan', kindLabel: 'Loan', late: !!late, ...p, priority: l.priority, addedBy: l.addedBy });
  }
  for (const t of tripItemsDue(model)) {
    const due = new Date(t.dueDate + 'T00:00:00');
    entries.push({ key: `plan:${t.itemId}`, kind: 'plan', id: t.tripId, itemId: t.itemId, title: t.title, kindLabel: t.tripName, due, late: due < start, amount: t.amount, months: 1, owed: t.dueDate <= endISO ? t.amount : 0 });
  }
  entries.sort((a, b) => {
    if (!a.due !== !b.due) return a.due ? -1 : 1;
    return (a.due && b.due ? a.due.getTime() - b.due.getTime() : 0) || priorityRank(a.priority) - priorityRank(b.priority) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
  });

  const days = (d: Date) => Math.round((d.getTime() - start.getTime()) / 86400000);
  const place = (e: ToPayEntry): ToPaySection['id'] => (e.late ? 'late' : !e.due ? 'nodate' : days(e.due) <= 7 ? 'week' : e.due <= monthEnd ? 'month' : 'later');
  const sections = ([['late', 'Past due'], ['week', 'This week'], ['month', 'Later this month'], ['later', 'Coming up'], ['nodate', 'No due date']] as const)
    .map(([id, title]) => {
      const items = entries.filter((e) => place(e) === id);
      return { id, title, items, total: cents(items.reduce((s, e) => s + (e.owed || e.amount), 0)) };
    })
    .filter((s) => s.items.length > 0);

  // Paid this month: everything paid on it this month, added up (two payments = one row).
  const paid: ToPayPaid[] = [];
  const addPaid = (row: Omit<ToPayPaid, 'key' | 'amount' | 'on' | 'by'>, payments: { amount: number; on: string; by?: string }[]) => {
    const inMonth = payments.filter((p) => p.amount > 0 && (p.on || '').startsWith(ym)).sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));
    if (inMonth.length) paid.push({ ...row, key: `${row.kind}:${row.id}`, amount: cents(inMonth.reduce((s, p) => s + p.amount, 0)), on: inMonth[0].on, by: inMonth[0].by });
  };
  const cycles = (r: { cycles?: any[] }) => (r.cycles || []).map((c) => ({ amount: Number(c.amountPaid) || 0, on: c.paidDate || '', by: c.paidBy }));
  for (const b of model.bills || []) addPaid({ kind: 'bill', id: b.id, title: b.name || 'Untitled bill', regular: !!b.regular }, cycles(b));
  for (const d of model.debts || []) addPaid({ kind: 'debt', id: d.id, title: d.creditorOrPerson || 'Debt', paidOff: !!d.finished }, cycles(d));
  for (const l of model.loans || []) {
    if (l.direction === 'lent') continue;
    addPaid({ kind: 'loan', id: l.id, title: l.name || 'Untitled loan', paidOff: loanOutstandingBalance(l) <= 0.005 }, (l.actualPayments || []).map((p) => ({ amount: num(p.actual), on: p.date, by: p.addedBy })));
  }
  paid.sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));

  return {
    sections,
    paid,
    stillToPay: cents(entries.reduce((s, e) => s + e.owed, 0)),
    paidTotal: cents(paid.reduce((s, p) => s + p.amount, 0)),
    leftCount: entries.filter((e) => e.owed > 0).length,
  };
}

// "Was due Dec 18", "Due today", "Due Sat, Dec 26".
export function dueWords(due: Date | null, late: boolean, today: Date = new Date(), verb: string = 'Due'): string {
  if (!due) return 'No date set';
  if (late) return `Was due ${dateText(due)}`;
  const days = Math.round((due.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000);
  return `${verb} ${days === 0 ? 'today' : days === 1 ? 'tomorrow' : dateText(due, { weekday: days <= 7 })}`;
}
