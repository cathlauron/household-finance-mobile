import { isTrackedLoan, loanCoverage } from './loanSchedule';
import { todayISO } from './dateUtils';
import { loanOutstandingBalance } from './balanceProjection';
import { owedView } from './subscriptions';
import { withMissed } from './billPayments';
import type { Bill, Debt, Loan } from './types';

type Cycle = {
  id: string;
  dueDate?: string;
  amountDue?: number | string;
  amountPaid?: number | string;
  carriedIn?: number | string;
};
type CycleRecord = {
  id: string;
  name?: string;
  creditorOrPerson?: string;
  minPayment?: number | string;
  cycles?: Cycle[];
};

export type OverdueItem = {
  kind: 'bill' | 'debt' | 'loan';
  id: string;
  cycleId?: string; // bills and debts only
  name: string;
  dueDate: string;
  amountOwed: number;
  // Cath, 2026-11-24: a debt with a minimum is overdue by its minimum; this is all it still owes.
  fullOwed?: number;
  key: string; // used by the bell's read-state file
};

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return isNaN(n) ? 0 : n;
}

// A cycle is overdue when its due date is before today (local date)
// AND amountDue - amountPaid is still above zero.
function scanCycles(records: CycleRecord[] | undefined, kind: 'bill' | 'debt', today: string): OverdueItem[] {
  const out: OverdueItem[] = [];
  (records || []).forEach(r => {
    (r.cycles || []).forEach(c => {
      if (!c.dueDate || c.dueDate >= today) return;
      const owed = num(c.amountDue) - num(c.amountPaid);
      if (owed <= 0) return;
      const min = kind === 'debt' ? num(r.minPayment) : 0;
      const shown = min > 0 ? Math.min(owed, Math.round((min + num(c.carriedIn)) * 100) / 100) : owed;
      out.push({
        kind,
        id: r.id,
        cycleId: c.id,
        name: (kind === 'bill' ? r.name : r.creditorOrPerson) || (kind === 'bill' ? 'Bill' : 'Debt'),
        dueDate: c.dueDate,
        amountOwed: shown,
        ...(shown < owed ? { fullOwed: owed } : {}),
        key: `overdue:${kind}:${r.id}:${c.id}`,
      });
    });
  });
  return out;
}

// Only ONE-TIME loans you owe (borrowed) can be overdue. Recurring loans have no
// cycles, so there is no reliable way to call them late.
function scanLoans(loans: Loan[] | undefined, today: string): OverdueItem[] {
  const out: OverdueItem[] = [];
  (loans || []).forEach(l => {
    if (l.direction !== 'borrowed') return;
    // Version 3: a repeating loan with a First payment date shows its missed payments.
    if (isTrackedLoan(l)) {
      const { missed, nextOpen, paidTowardNext } = loanCoverage(l, today);
      const owed = loanOutstandingBalance(l);
      if (!missed.length || owed <= 0) return;
      const each = typeof l.expectedPayment === 'number' ? l.expectedPayment : 0;
      // Cath 2026-10-27: money already paid toward the oldest one is taken off.
      const already = nextOpen === missed[0] ? paidTowardNext : 0;
      out.push({
        kind: 'loan',
        id: l.id,
        name: l.name || 'Loan',
        dueDate: missed[0],
        amountOwed: Math.min(owed, each > 0 ? Math.round((each * missed.length - already) * 100) / 100 : owed),
        key: `overdue:loan:${l.id}:${missed[0]}`,
      });
      return;
    }
    if (l.recurringType !== 'onetime') return;
    const due = l.dueDate && typeof l.dueDate.date === 'string' ? l.dueDate.date : '';
    if (!due || due >= today) return;
    const owed = loanOutstandingBalance(l);
    if (owed <= 0) return;
    out.push({
      kind: 'loan',
      id: l.id,
      name: l.name || 'Loan',
      dueDate: due,
      amountOwed: owed,
      key: `overdue:loan:${l.id}`,
    });
  });
  return out;
}

// Everything overdue right now, oldest first.
// 2.2 speed sweep: worked out once per version of your data (and per day) and reused;
// the Bills, Debts and Loans pages used to redo it on every key typed in their forms.
const overdueCache = new WeakMap<object, { today: string; items: OverdueItem[] }>();
export function getOverdueItems(
  model: { bills?: CycleRecord[]; debts?: CycleRecord[]; loans?: Loan[] }
): OverdueItem[] {
  const today = todayISO();
  const hit = overdueCache.get(model);
  if (hit && hit.today === today) return hit.items;
  const items = overdueNow(model, today);
  overdueCache.set(model, { today, items });
  return items;
}

function overdueNow(
  model: { bills?: CycleRecord[]; debts?: CycleRecord[]; loans?: Loan[] },
  today: string
): OverdueItem[] {
  return [
    // B-142: a cancelled subscription is never late.
    // B-149: every missed month, not only the saved one.
    ...scanCycles((model.bills || []).map((b) => withMissed(owedView(b as unknown as Bill), today)), 'bill', today),
    ...scanCycles((model.debts || []).map((d) => withMissed(d as unknown as Debt, today)), 'debt', today),
    ...scanLoans(model.loans, today),
  ].sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
}
