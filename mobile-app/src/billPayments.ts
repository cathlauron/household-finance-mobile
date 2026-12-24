import type { Bill, Debt, BillCycle, PaymentMethod } from './types';
import { getNextDueDate } from './recurrence';
import { makeId } from './utils';
import { todayISO } from './dateUtils';

// Redesign: paying bills and debts ("Mark as paid" on the Bill page).
//
// A bill or debt keeps a list of cycles. Paid cycles stay as history; the last unpaid
// one is the CURRENT cycle (what's due next). Marking it paid records the amount and
// date, then — for anything that repeats — adds the next cycle on the next due date.
// Paying creates the matching "money out" automatically: Transactions already lists
// every paid cycle (see transactions.ts).

type CycleRecord = Bill | Debt;

function num(v: unknown): number {
  return typeof v === 'number' ? v : 0;
}

export function isCyclePaid(c: BillCycle): boolean {
  return num(c.amountDue) > 0 && num(c.amountPaid) >= num(c.amountDue);
}

// The cycle Pay works on. B-138 (Cath, 2026-12-24): the OLDEST unpaid one with an amount, so a
// month missed earlier is cleared first instead of staying past due forever. A month that
// already has some money on it, or has no amount, keeps the older rule (latestOpenCycle).
export function currentCycle(record: CycleRecord): BillCycle | undefined {
  let oldest: BillCycle | undefined;
  for (const c of record.cycles || []) {
    if (!c.dueDate || num(c.amountDue) <= 0 || num(c.amountPaid) > 0) continue;
    if (!oldest || c.dueDate < oldest.dueDate) oldest = c;
  }
  return oldest ?? latestOpenCycle(record);
}

// The last unpaid cycle, or the newest cycle if all are paid: the one the edit forms change
// (withEditedCurrentCycle) and reminders are about.
export function latestOpenCycle(record: CycleRecord): BillCycle | undefined {
  const cycles = record.cycles || [];
  for (let i = cycles.length - 1; i >= 0; i--) if (!isCyclePaid(cycles[i])) return cycles[i];
  return cycles[cycles.length - 1];
}

export function paidCycles(record: CycleRecord): BillCycle[] {
  return (record.cycles || []).filter((c) => num(c.amountPaid) > 0).sort((a, b) => ((a.paidDate || a.dueDate) < (b.paidDate || b.dueDate) ? 1 : -1));
}

// The due date of the newest paid cycle — Left to Spend skips occurrences up to it.
export function lastPaidDueDate(record: CycleRecord): string | null {
  let latest: string | null = null;
  (record.cycles || []).forEach((c) => {
    if (isCyclePaid(c) && c.dueDate && (!latest || c.dueDate > latest)) latest = c.dueDate;
  });
  return latest;
}

// The payment Undo takes back: the one logged last (by its time stamp; without one, the
// newest paid date, and the later one on a tie).
export function lastPayment(record: CycleRecord): BillCycle | undefined {
  let last: BillCycle | undefined;
  for (const c of record.cycles || []) {
    if (num(c.amountPaid) <= 0) continue;
    const at = c.paidAt ?? c.loggedAt;
    const lastAt = last?.paidAt ?? last?.loggedAt;
    const newer = !last || (at && lastAt && at !== lastAt ? at > lastAt : (c.paidDate || '') >= (last.paidDate || ''));
    if (newer) last = c;
  }
  return last;
}

export function wasPaidThisMonth(record: CycleRecord, today: Date = new Date()): boolean {
  const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  return (record.cycles || []).some((c) => num(c.amountPaid) > 0 && (c.paidDate || '').startsWith(ym));
}

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The due date that follows `afterISO` on this record's schedule (null for one-time).
export function nextDueAfter(record: CycleRecord, afterISO: string): string | null {
  if (record.recurringType === 'onetime') return null;
  const after = new Date(afterISO + 'T00:00:00');
  if (isNaN(after.getTime())) return null;
  after.setDate(after.getDate() + 1);
  const next = getNextDueDate(record.recurringType, record.dueDate, after, record.customStartDate, record.customFreq, record.customOccurrenceCount);
  return next ? toISO(next) : null;
}

// The least that should be paid on the current cycle: a debt's minimum payment plus
// anything carried over from last time (never more than the amount due). Without a
// minimum it is the whole amount due.
export function minimumDue(record: CycleRecord, cur: BillCycle | undefined): number {
  if (!cur) return 0;
  const due = num(cur.amountDue);
  const min = num((record as Debt).minPayment);
  if (min <= 0) return due;
  return Math.min(due, min + num(cur.carriedIn));
}

// Cath, 2026-11-24 (mockup three-updates, part 3): a debt with "Pay at least" shows that
// minimum on its due date (and Left to Spend counts it), with the full amount still to pay
// beside it. Without a minimum, or when what is left is less, it is the full amount.
export function debtShownAmount(debt: Debt): { amount: number; full: number; isMinimum: boolean } {
  const full = Math.round((debt.cycles || []).reduce((s, c) => s + Math.max(0, num(c.amountDue) - num(c.amountPaid)), 0) * 100) / 100;
  const cur = currentCycle(debt);
  const min = num(debt.minPayment);
  if (min <= 0 || !cur || isCyclePaid(cur)) return { amount: full, full, isMinimum: false };
  const amount = Math.min(full, Math.round((min + num(cur.carriedIn)) * 100) / 100);
  return { amount, full, isMinimum: amount < full };
}

// Marks the current cycle paid today, and queues the next one if it repeats.
// `amount` (debts only) can be less than the amount due:
//  - Repeating debt: the unpaid part of the MINIMUM, plus any late fee, is added to the
//    next amount due. Paying more than the minimum doesn't change the next amount.
//  - One-time debt: whatever is still owed (plus any late fee) stays as a new amount
//    due on the same date, so the debt shrinks by what was paid.
// Without `amount` it is paid in full (bills, and debts paid in full).
export function markPaid<T extends CycleRecord>(
  record: T,
  pm?: PaymentMethod,
  date: string = todayISO(),
  amount?: number,
  lateFee: number = 0,
  // Cath, 2026-10-27 (canvas R4): "Just record it": no account, no time stamp (so no
  // balance, spending or forecast counts it), only the history. `feePaid`: a fee paid
  // with the payment (shown in History; from an account it's its own Fees entry).
  // Cath, 2026-10-27 (canvas R2): `receiptPhoto`: a receipt kept with this payment.
  opts: { recordedOnly?: boolean; feePaid?: number; feeTxnId?: string; receiptPhoto?: string; investEntryId?: string; finish?: boolean } = {}
): T {
  const cur = currentCycle(record);
  if (!cur || isCyclePaid(cur)) return record;
  const due = num(cur.amountDue);
  const paidAmt = typeof amount === 'number' ? Math.max(0, Math.round(amount * 100) / 100) : due;
  const fee = Math.max(0, Math.round(lateFee * 100) / 100);
  const partial = paidAmt < due;
  const feePaid = Math.max(0, Math.round((opts.feePaid || 0) * 100) / 100);
  const { paymentMethod: _drop, paidAt: _dropAt, receiptPhoto: _rp, investEntryId: _ie, ...curWithoutAccount } = cur;
  // Code review 2026-10-27: flags from an earlier (undone) recording never carry over.
  const { recordedOnly: _r, feePaid: _f, feeTxnId: _t, loggedAt: _l, receiptPhoto: _rp2, investEntryId: _ie2, ...curClean } = cur;
  const receipt = opts.receiptPhoto ? { receiptPhoto: opts.receiptPhoto } : {};
  const paid: BillCycle = opts.recordedOnly
    ? {
        ...curWithoutAccount,
        amountPaid: paidAmt,
        paidDate: date,
        recordedOnly: true,
        loggedAt: Date.now(),
        ...(partial ? { amountDue: paidAmt, dueBefore: due } : {}),
        ...(fee > 0 ? { lateFee: fee } : {}),
        ...(feePaid > 0 ? { feePaid, ...(opts.feeTxnId ? { feeTxnId: opts.feeTxnId } : {}) } : {}),
        ...receipt,
        ...(opts.investEntryId ? { investEntryId: opts.investEntryId } : {}),
      }
    : {
        ...curClean,
        amountPaid: paidAmt,
        paidDate: date,
        paidAt: Date.now(),
        paymentMethod: pm ?? cur.paymentMethod,
        ...(partial ? { amountDue: paidAmt, dueBefore: due } : {}),
        ...(fee > 0 ? { lateFee: fee } : {}),
        ...(feePaid > 0 ? { feePaid, ...(opts.feeTxnId ? { feeTxnId: opts.feeTxnId } : {}) } : {}),
        ...receipt,
      };
  const cycles = (record.cycles || []).map((c) => (c.id === cur.id ? paid : c));
  // B-139: the full amount was paid, so the debt is over (a late fee is still owed, so not then).
  if (opts.finish && !partial && fee === 0) return finishDebt({ ...record, cycles } as T & Debt, date) as T;
  const base = {
    id: makeId('cycle'),
    amountPaid: '' as const,
    paidDate: '',
    notes: '',
    // A recorded-only payment has no account; the next one keeps the usual account.
    paymentMethod: opts.recordedOnly ? cur.paymentMethod : paid.paymentMethod,
    ...(cur.feesPortion !== undefined ? { feesPortion: cur.feesPortion } : {}),
  };
  const nextDue = nextOpenDueAfter({ ...record, cycles } as T, cur.dueDate || date);
  // B-138: a later month is already waiting, so none is added. What wasn't paid of this one
  // goes onto that month, and `keptNext` lets Undo take exactly that off again.
  const waiting = cycles
    .filter((c) => c.id !== cur.id && !isCyclePaid(c) && !!cur.dueDate && c.dueDate > cur.dueDate)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
  if (waiting) {
    const carry = Math.round(((nextDue ? Math.max(0, minimumDue(record, cur) - paidAmt) : Math.max(0, due - paidAmt)) + fee) * 100) / 100;
    return {
      ...record,
      cycles: cycles.map((c) =>
        c.id === cur.id
          ? { ...c, keptNext: { id: waiting.id, carry } }
          : c.id === waiting.id && carry > 0
          ? { ...c, amountDue: Math.round((num(c.amountDue) + carry) * 100) / 100, carriedIn: Math.round((num(c.carriedIn) + carry) * 100) / 100 }
          : c
      ),
    };
  }
  if (nextDue) {
    const normal = Math.max(0, due - num(cur.carriedIn));
    const carry = Math.max(0, minimumDue(record, cur) - paidAmt) + fee;
    cycles.push({ ...base, dueDate: nextDue, amountDue: Math.round((normal + carry) * 100) / 100, ...(carry > 0 ? { carriedIn: carry } : {}) });
  } else if (partial || fee > 0) {
    const left = Math.max(0, due - paidAmt) + fee;
    cycles.push({ ...base, dueDate: cur.dueDate || date, amountDue: Math.round(left * 100) / 100, ...(fee > 0 ? { carriedIn: fee } : {}) });
  }
  return { ...record, cycles };
}

// B-139 (Cath, 2026-12-24: "debt will be paid in full when the full amount is being paid. it
// only stays on repeat if we are only paying the monthly payment"). Does this payment end a
// repeating debt? 'unsure': no "Pay at least" is saved, so the amount could be the whole debt
// or one month of it.
export function paysOffDebt(debt: Debt, amount: number): 'yes' | 'no' | 'unsure' {
  const cur = currentCycle(debt);
  if (!cur || isCyclePaid(cur) || debt.recurringType === 'onetime') return 'no';
  const due = num(cur.amountDue);
  if (due <= 0 || Math.round(amount * 100) < Math.round(due * 100)) return 'no';
  if ((debt.cycles || []).some((c) => c.id !== cur.id && !isCyclePaid(c) && num(c.amountDue) > 0)) return 'no';
  const min = num(debt.minPayment);
  return min > 0 && min < due ? 'yes' : 'unsure';
}

// Ends a repeating debt: its payments stay, its unpaid months go (kept in `finished`).
export function finishDebt<T extends Debt>(debt: T, on: string = todayISO()): T {
  if (debt.recurringType === 'onetime') return debt;
  const cycles = debt.cycles || [];
  const last = lastPayment(debt);
  return {
    ...debt,
    recurringType: 'onetime',
    dueDate: { date: last?.dueDate || on },
    cycles: cycles.filter((c) => num(c.amountPaid) > 0),
    finished: { on, recurringType: debt.recurringType, dueDate: debt.dueDate, open: cycles.filter((c) => num(c.amountPaid) <= 0) },
  };
}

// "I still owe on this": the debt as it was before it was finished.
export function reopenDebt<T extends Debt>(debt: T): T {
  if (!debt.finished) return debt;
  const { finished, ...rest } = debt;
  const back = { ...rest, recurringType: finished.recurringType, dueDate: finished.dueDate, cycles: [...(debt.cycles || []), ...finished.open] } as unknown as T;
  // Finished by the payment itself: no next month was ever added, so it is added now.
  const last = lastPayment(back);
  const next = last && back.cycles.every(isCyclePaid) ? nextOpenDueAfter(back, last.dueDate || last.paidDate) : null;
  if (!last || !next) return back;
  const amountDue = Math.round((num(last.amountDue) - num(last.carriedIn)) * 100) / 100;
  return { ...back, cycles: [...back.cycles, { id: makeId('cycle'), dueDate: next, amountDue, amountPaid: '', paidDate: '', notes: '', paymentMethod: last.paymentMethod }] };
}

// Undoes the newest payment: unpays it and removes the untouched next cycle it queued.
export function undoLastPayment<T extends CycleRecord>(done: T): T {
  // B-139: undoing the payment that ended a debt brings the debt back first.
  const record = ('finished' in done && done.finished ? reopenDebt(done as Debt) : done) as T;
  let cycles = [...(record.cycles || [])];
  const paid = lastPayment(record);
  const idx = paid ? cycles.indexOf(paid) : -1;
  if (idx < 0) return record;
  const last = cycles[cycles.length - 1];
  const kept = cycles[idx].keptNext;
  if (kept) {
    // B-138: the next month was there before this payment, so it stays; only what was carried goes.
    cycles = cycles.map((c) => {
      if (c.id !== kept.id || kept.carry <= 0 || num(c.amountPaid) > 0) return c;
      const { carriedIn, ...rest } = c;
      const left = Math.round((num(carriedIn) - kept.carry) * 100) / 100;
      return { ...rest, amountDue: Math.max(0, Math.round((num(c.amountDue) - kept.carry) * 100) / 100), ...(left > 0 ? { carriedIn: left } : {}) };
    });
  } else if (idx !== cycles.length - 1 && num(last.amountPaid) === 0 && !last.notes) cycles.pop();
  const { dueBefore, lateFee, recordedOnly, feePaid, feeTxnId, loggedAt, receiptPhoto, investEntryId, keptNext, ...rest } = cycles[idx];
  cycles[idx] = { ...rest, amountPaid: '', paidDate: '', paidAt: undefined, ...(typeof dueBefore === 'number' ? { amountDue: dueBefore } : {}) };
  return { ...record, cycles };
}

// For the edit form: change the CURRENT cycle only, keeping paid history.
// The due date only moves when the schedule itself changed.
export function withEditedCurrentCycle(
  existing: BillCycle[] | undefined,
  patch: Partial<BillCycle>,
  newScheduleDueISO: string,
  scheduleChanged: boolean
): BillCycle[] {
  const cycles = [...(existing || [])];
  let idx = -1;
  for (let i = cycles.length - 1; i >= 0; i--) if (!isCyclePaid(cycles[i])) { idx = i; break; }
  if (idx < 0) {
    cycles.push({ id: makeId('cycle'), dueDate: newScheduleDueISO, amountDue: '', amountPaid: '', paidDate: '', notes: '', ...patch });
    return cycles;
  }
  const cur = cycles[idx];
  cycles[idx] = { ...cur, ...patch, dueDate: scheduleChanged || !cur.dueDate ? newScheduleDueISO : cur.dueDate };
  return cycles;
}

// ---- Version 3 (Cath, canvas M4): paid, then the due date moved ----
// A payment stays tied to the due date the bill had when it was paid. When the due date
// is moved afterwards (often from "no due date" to a real one), the app asks which bill
// the latest payment was for, so it isn't ignored.

function dayBefore(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() - 1);
  return toISO(d);
}

// The next due date after `afterISO` that has no paid cycle on it yet.
export function nextOpenDueAfter(record: CycleRecord, afterISO: string): string | null {
  const paid = new Set((record.cycles || []).filter(isCyclePaid).map((c) => c.dueDate));
  let next = nextDueAfter(record, afterISO);
  for (let guard = 0; next && paid.has(next) && guard < 400; guard++) next = nextDueAfter(record, next);
  return next;
}

export type PaymentPlacement = {
  cycleId: string; // the paid cycle being placed
  paidDate: string;
  amountPaid: number;
  newDue: string; // the due date just picked (suggested)
  other: string | null; // the bill of the month it was paid in; null = nothing to ask
};

// After an edit (record already has the new schedule and cycles), returns the payment
// to place, or null when no payment is affected. `other` null means place it on the new
// due date without asking (paid in that same month, or a one-time bill).
export function paymentToPlace(record: CycleRecord, newDueISO: string): PaymentPlacement | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDueISO)) return null;
  const paid = (record.cycles || []).filter((c) => isCyclePaid(c) && !!c.paidDate);
  if (!paid.length) return null;
  if (paid.some((c) => c.dueDate === newDueISO)) return null; // that bill is already paid
  const latest = paid.reduce((a, b) => ((b.paidDate || '') > (a.paidDate || '') ? b : a));
  const base = { cycleId: latest.id, paidDate: latest.paidDate, amountPaid: num(latest.amountPaid), newDue: newDueISO };
  // A one-time bill is a single bill: once paid, a new date just moves the paid bill.
  if (record.recurringType === 'onetime') return { ...base, other: null };
  if (newDueISO > (latest.paidDate || '')) return null; // the new date is after the payment: nothing to place
  const paidMonthStart = latest.paidDate.slice(0, 7) + '-01';
  const other = nextDueAfter(record, dayBefore(paidMonthStart));
  if (!other || other === newDueISO || other.slice(0, 7) === newDueISO.slice(0, 7)) return { ...base, other: null };
  return { ...base, other };
}

// Puts the payment on `forISO` (the new due date or `other`) and sets the bill that's
// due next: after the new due date when the payment covers it, or the new due date itself
// (overdue) when the payment belongs to the later month.
export function placePayment<T extends CycleRecord>(record: T, p: PaymentPlacement, forISO: string): T {
  let cycles = (record.cycles || []).map((c) => (c.id === p.cycleId ? { ...c, dueDate: forISO } : c));
  const withPaid = { ...record, cycles } as T;
  let idx = -1;
  for (let i = cycles.length - 1; i >= 0; i--) if (!isCyclePaid(cycles[i])) { idx = i; break; }
  const nextDue = forISO === p.newDue ? nextOpenDueAfter(withPaid, forISO) : p.newDue;
  if (idx >= 0) {
    if (nextDue) cycles[idx] = { ...cycles[idx], dueDate: nextDue };
    else if (num(cycles[idx].amountPaid) === 0) cycles = cycles.filter((_, i) => i !== idx); // one-time: nothing left to pay
  } else if (nextDue) {
    const src = cycles.find((c) => c.id === p.cycleId);
    cycles = [...cycles, { id: makeId('cycle'), dueDate: nextDue, amountDue: num(src?.amountDue) || p.amountPaid, amountPaid: '', paidDate: '', notes: '', paymentMethod: src?.paymentMethod }];
  }
  return { ...record, cycles };
}
