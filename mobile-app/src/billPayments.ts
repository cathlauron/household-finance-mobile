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
  for (const c of settled(record).cycles || []) {
    if (!c.dueDate || num(c.amountDue) <= 0 || num(c.amountPaid) > 0) continue;
    if (!oldest || c.dueDate < oldest.dueDate) oldest = c;
  }
  return oldest ?? latestOpenCycle(record);
}

// The last unpaid cycle, or the newest cycle if all are paid: the one the edit forms change
// (withEditedCurrentCycle) and reminders are about.
export function latestOpenCycle(record: CycleRecord): BillCycle | undefined {
  const cycles = settled(record).cycles || [];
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

// B-154 (Cath, 2026-12-24: "Show what's left"): paying a repeating debt with "Pay at least" takes
// the payment off what is owed, so the next month asks for what's left. Such a month is marked
// `balance`: its amount is the whole debt, with anything carried over already in it. A minimum as
// big as the amount says nothing about a total, so that keeps asking for the same each month.
const usualOf = (c: BillCycle): number => (c.balance ? num(c.amountDue) : cents(num(c.amountDue) - num(c.carriedIn)));
function goesDown(record: CycleRecord, cur: BillCycle): boolean {
  const min = num((record as Debt).minPayment);
  return record.recurringType !== 'onetime' && min > 0 && (!!cur.balance || min < usualOf(cur));
}

// What is left of such a debt for a month not saved yet, once every month before it is paid by
// its minimum. Null for anything else.
export function leftOnDay(record: CycleRecord, dueISO: string): number | null {
  const cur = latestOpenCycle(record);
  if (!cur || isCyclePaid(cur) || !cur.dueDate || !goesDown(record, cur)) return null;
  const min = num((record as Debt).minPayment);
  let left = cents(num(cur.amountDue) - num(cur.amountPaid) - minimumDue(record, cur));
  let due = followingDue(record, cur.dueDate);
  for (let guard = 0; due && due < dueISO && left > 0 && guard < 400; guard++) {
    left = cents(left - min);
    due = followingDue(record, due);
  }
  return Math.max(0, left);
}

// ---- Missed months (B-149) ----
// Cath, 2026-12-24: "Yes, count every missed month". A round is only saved when the one before
// it is paid, so the months missed after an unpaid one were never owed. They are worked out from
// the schedule each time and never saved by looking, so two phones always agree.

const cents = (v: number) => Math.round(v * 100) / 100;

// A round's id comes from its due date, so the same month made on two phones is one round. A
// round moved to another day keeps its id, so one already taken gets a number behind it.
function roundId(record: CycleRecord, dueISO: string): string {
  const id = `cycle-${record.id}-${dueISO}`;
  const taken = new Set((record.cycles || []).map((c) => c.id));
  let n = 1;
  while (taken.has(n === 1 ? id : `${id}-${n}`)) n++;
  return n === 1 ? id : `${id}-${n}`;
}

// Marked Not owed. A monthly one is matched by its month, as its due day may have been moved since.
export function isNotOwed(record: CycleRecord, dueISO: string): boolean {
  const marks = record.notOwed;
  if (!marks) return false;
  return !!marks[dueISO] || (record.recurringType === 'monthly' && Object.keys(marks).some((d) => d.slice(0, 7) === dueISO.slice(0, 7)));
}

// The round after the one due on `afterISO`: not paid, not marked Not owed, and for a monthly one
// never in the same month (its due day may have been moved since).
function followingDue(record: CycleRecord, afterISO: string): string | null {
  let next = nextOpenDueAfter(record, afterISO);
  while (next && record.recurringType === 'monthly' && next.slice(0, 7) === afterISO.slice(0, 7)) next = nextOpenDueAfter(record, next);
  return next;
}

// The record with every round its schedule has asked for since the newest saved one: the missed
// ones, then the one coming next. Only for reading what is owed: never save this copy.
// A past due subscription is cancelled instead (B-147), so it has none.
const missedCache = new WeakMap<object, { today: string; view: CycleRecord }>();
export function withMissed<T extends CycleRecord>(record: T, today: string = todayISO()): T {
  const hit = missedCache.get(record);
  if (hit && hit.today === today) return hit.view as T;
  const view = missedNow(settled(record, today), today);
  missedCache.set(record, { today, view });
  return view;
}

function missedNow<T extends CycleRecord>(record: T, today: string): T {
  if (record.recurringType === 'onetime' || (record as Bill).isSubscription || record.oneAtATime) return record;
  let newest: BillCycle | undefined;
  for (const c of record.cycles || []) if (c.dueDate && (!newest || c.dueDate > newest.dueDate)) newest = c;
  if (!newest || newest.dueDate >= today || isCyclePaid(newest)) return record;
  const usual = usualOf(newest);
  if (usual <= 0) return record;
  // A debt with "Pay at least" owes its minimum each month, until that adds up to all of it.
  const min = num((record as Debt).minPayment);
  let left = goesDown(record, newest) ? cents(usual - min - (newest.balance ? num(newest.carriedIn) : 0)) : Infinity;
  const added: BillCycle[] = [];
  let due = followingDue(record, newest.dueDate);
  for (let guard = 0; due && left > 0 && guard < 400; guard++) {
    added.push(newRound(record, due, left < min ? left : usual, newest));
    left = cents(left - min);
    if (due >= today) break;
    due = followingDue(record, due);
  }
  return added.length ? { ...record, cycles: [...record.cycles, ...added] } : record;
}

function newRound(record: CycleRecord, dueDate: string, amountDue: number, like: BillCycle): BillCycle {
  return {
    id: roundId(record, dueDate),
    dueDate,
    amountDue,
    amountPaid: '',
    paidDate: '',
    notes: '',
    ...(like.paymentMethod ? { paymentMethod: like.paymentMethod } : {}),
    ...(like.feesPortion !== undefined ? { feesPortion: like.feesPortion } : {}),
    ...(like.balance ? { balance: true } : {}),
  };
}

// Every unpaid round due up to a day, the oldest first (missed ones included).
export function openRounds(record: CycleRecord, untilISO: string, today: string = todayISO()): BillCycle[] {
  return (withMissed(record, today).cycles || [])
    .filter((c) => !!c.dueDate && c.dueDate <= untilISO && num(c.amountDue) - num(c.amountPaid) > 0)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
}

// The record without the saved rounds that are marked Not owed. If none is left waiting, the next
// one takes its place, the way paying does. (Read everywhere, as two phones marking different
// months can leave a marked round saved.)
const settledCache = new WeakMap<object, { today: string; out: CycleRecord }>();
export function settled<T extends CycleRecord>(record: T, today: string = todayISO()): T {
  if (!record.notOwed && !record.oneAtATime) return record;
  const hit = settledCache.get(record);
  if (hit && hit.today === today) return hit.out as T;
  const out = latestOnly(dropNotOwed(record), today);
  settledCache.set(record, { today, out });
  return out;
}

// B-150 (Cath, 2026-12-24: "bahay bebi should only be counted once", "Every 2 weeks, never adds
// up"): the one unpaid round is always the latest one due. A newer one takes the place of the one
// missed before it, so paying it clears everything.
function latestOnly<T extends CycleRecord>(record: T, today: string): T {
  if (!record.oneAtATime || record.recurringType === 'onetime' || (record as Bill).isSubscription) return record;
  const open = (record.cycles || []).filter((c) => !!c.dueDate && !isCyclePaid(c) && num(c.amountDue) > 0 && num(c.amountPaid) <= 0).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1));
  if (!open.length) return record;
  const due = open.filter((c) => c.dueDate <= today);
  const keep = due.length ? due[due.length - 1] : open[0];
  let at = keep.dueDate;
  for (let guard = 0; guard < 400; guard++) {
    const next = followingDue(record, at);
    if (!next || next > today) break;
    at = next;
  }
  if (open.length === 1 && at === keep.dueDate) return record;
  return { ...record, cycles: record.cycles.filter((c) => c === keep || !open.includes(c)).map((c) => (c === keep ? { ...c, dueDate: at } : c)) };
}

function dropNotOwed<T extends CycleRecord>(record: T): T {
  if (!record.notOwed) return record;
  const off = (record.cycles || []).filter((c) => !isCyclePaid(c) && num(c.amountPaid) <= 0 && !!record.notOwed![c.dueDate]);
  const last = off.sort((a, b) => (a.dueDate < b.dueDate ? 1 : -1))[0];
  let out = record;
  if (last) {
    out = { ...record, cycles: record.cycles.filter((c) => !off.includes(c)) };
    const due = out.cycles.some((c) => !isCyclePaid(c) && num(c.amountDue) > 0) ? null : followingDue(out, last.dueDate);
    if (due) out = { ...out, cycles: [...out.cycles, newRound(out, due, usualOf(last), last)] };
  }
  return out;
}

// "Not owed" on one missed month.
export function markNotOwed<T extends CycleRecord>(before: T, dueISO: string, today: string = todayISO()): T {
  const record = before.oneAtATime ? settled(before, today) : before;
  const round = dueISO < today ? openRounds(record, dueISO, today).find((c) => c.dueDate === dueISO && num(c.amountPaid) <= 0) : undefined;
  if (!round) return before;
  const saved = record.cycles.includes(round);
  return settled({
    ...record,
    notOwed: { ...record.notOwed, [dueISO]: { amount: num(round.amountDue), on: today, ...(saved ? { cycle: round } : {}) } },
  });
}

// "Put back": the month is owed again.
export function putBackOwed<T extends CycleRecord>(record: T, dueISO: string): T {
  const was = record.notOwed?.[dueISO];
  if (!was) return record;
  const { [dueISO]: _was, ...notOwed } = record.notOwed!;
  const cycles = [...(record.cycles || [])];
  if (!cycles.some((c) => c.dueDate === dueISO)) {
    const like = latestOpenCycle(record);
    const back = was.cycle ?? newRound(record, dueISO, was.amount, like ?? ({} as BillCycle));
    // In date order: the edit form and Undo look at the last one.
    const at = cycles.findIndex((c) => c.dueDate > dueISO);
    cycles.splice(at < 0 ? cycles.length : at, 0, back);
  }
  return { ...record, notOwed, cycles };
}

// Cath, 2026-11-24 (mockup three-updates, part 3): a debt with "Pay at least" shows that
// minimum on its due date (and Left to Spend counts it), with the full amount still to pay
// beside it. Without a minimum, or when what is left is less, it is the full amount.
// B-149: `amount` is every unpaid month up to the end of this one, `now` what Pay asks for (the
// oldest). A missed month adds its minimum, never the whole debt again.
export function debtShownAmount(debt: Debt, on: Date = new Date()): { amount: number; full: number; isMinimum: boolean } {
  const { amount, full, isMinimum } = debtOwed(debt, on);
  return { amount, full, isMinimum };
}
export function debtOwed(debt: Debt, on: Date = new Date()): { amount: number; full: number; isMinimum: boolean; now: number; months: number } {
  const unpaid = (c: BillCycle) => Math.max(0, num(c.amountDue) - num(c.amountPaid));
  const total = (list: BillCycle[], of: (c: BillCycle) => number) => cents(list.reduce((s, c) => s + of(c), 0));
  const saved = total(debt.cycles || [], unpaid);
  const cur = currentCycle(debt);
  if (!cur || isCyclePaid(cur)) return { amount: saved, full: saved, isMinimum: false, now: saved, months: 1 };
  const open = openRounds(debt, toISO(new Date(on.getFullYear(), on.getMonth() + 1, 0)), toISO(on));
  const rounds = open.length ? open : [cur];
  const min = num(debt.minPayment);
  const ask = (c: BillCycle) => (min > 0 ? Math.min(unpaid(c), cents(min + num(c.carriedIn))) : unpaid(c));
  const full = min > 0 ? saved : total(rounds, unpaid);
  const amount = Math.min(full, total(rounds, ask));
  return { amount, full, isMinimum: min > 0 && amount < full, now: ask(cur), months: rounds.length };
}

// Marks the current cycle paid today, and queues the next one if it repeats.
// `amount` (debts only) can be less than the amount due:
//  - Repeating debt: the unpaid part of the MINIMUM, plus any late fee, is added to the
//    next amount due. With "Pay at least", the next amount is what's left of the debt (B-154).
//  - One-time debt: whatever is still owed (plus any late fee) stays as a new amount
//    due on the same date, so the debt shrinks by what was paid.
// Without `amount` it is paid in full (bills, and debts paid in full).
export function markPaid<T extends CycleRecord>(
  saved: T,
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
  const record = settled(saved);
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
  const nextDue = followingDue({ ...record, cycles } as T, cur.dueDate || date);
  // B-138: a later month is already waiting, so none is added. What wasn't paid of this one
  // goes onto that month, and `keptNext` lets Undo take exactly that off again.
  const waiting = cycles
    .filter((c) => c.id !== cur.id && !isCyclePaid(c) && !!cur.dueDate && c.dueDate > cur.dueDate)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1))[0];
  if (waiting) {
    const carry = Math.round(((nextDue ? Math.max(0, minimumDue(record, cur) - paidAmt) : Math.max(0, due - paidAmt)) + fee) * 100) / 100;
    // B-154: that month asks for the whole debt too, so the payment comes off it.
    const left = cents(num(waiting.amountDue) - paidAmt + fee);
    if (goesDown(record, cur) && partial && left > 0) {
      const { carriedIn, ...w } = waiting;
      const carriedNow = cents(num(carriedIn) + carry);
      const lower = { ...w, amountDue: left, balance: true, ...(carriedNow > 0 ? { carriedIn: carriedNow } : {}) };
      return { ...record, cycles: cycles.map((c) => (c.id === cur.id ? { ...c, keptNext: { id: waiting.id, carry, was: num(waiting.amountDue) } } : c.id === waiting.id ? lower : c)) };
    }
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
    const normal = Math.max(0, usualOf(cur));
    const carry = Math.max(0, minimumDue(record, cur) - paidAmt) + fee;
    const left = cents(due - paidAmt + fee);
    if (partial && goesDown(record, cur)) cycles.push({ ...base, id: roundId(record, nextDue), dueDate: nextDue, amountDue: left, balance: true, ...(carry > 0 ? { carriedIn: cents(carry) } : {}) });
    else cycles.push({ ...base, id: roundId(record, nextDue), dueDate: nextDue, amountDue: Math.round((normal + carry) * 100) / 100, ...(carry > 0 ? { carriedIn: carry } : {}) });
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
  return min > 0 && (min < due || !!cur.balance) ? 'yes' : 'unsure';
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
  const amountDue = usualOf(last);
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
      if (c.id !== kept.id || (kept.carry <= 0 && kept.was === undefined) || num(c.amountPaid) > 0) return c;
      const { carriedIn, ...rest } = c;
      const left = Math.round((num(carriedIn) - kept.carry) * 100) / 100;
      return { ...rest, amountDue: kept.was ?? Math.max(0, Math.round((num(c.amountDue) - kept.carry) * 100) / 100), ...(left > 0 ? { carriedIn: left } : {}) };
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

// The next due date after `afterISO` that has no paid cycle on it yet, and isn't marked Not owed.
export function nextOpenDueAfter(record: CycleRecord, afterISO: string): string | null {
  const paid = new Set((record.cycles || []).filter(isCyclePaid).map((c) => c.dueDate));
  let next = nextDueAfter(record, afterISO);
  for (let guard = 0; next && (paid.has(next) || isNotOwed(record, next)) && guard < 400; guard++) next = nextDueAfter(record, next);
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
