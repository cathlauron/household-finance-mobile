import React from 'react';
import { Alert } from 'react-native';
import PayFromSheet from './PayFromSheet';
import { showLeafTick } from './LeafTick';
import { useData } from '../DataContext';
import { alertNotSaved } from '../messages';
import { withFeeEntry } from '../payFees';
import { withEntry } from '../investments';
import { withLoanPayment } from '../paymentEdit';
import { takeOffSavedBalance } from '../takeOffBalance';
import { formatPeso, loanOutstandingBalance } from '../balanceProjection';
import { currentCycle, finishDebt, markPaid, minimumDue, paysOffDebt } from '../billPayments';
import { loanCoverage } from '../loanSchedule';
import { makeId } from '../utils';
import { todayISO } from '../dateUtils';
import type { Bill, Debt, HouseholdModel, Loan, PaymentMethod } from '../types';

// The one way to pay a bill, a debt or a loan: its page and the Pay button on its To-Pay row
// both open this sheet, so paying does exactly the same thing in both places.
// (Moved out of PayDetailScreen, 2026-12-24, when Pay came to the rows.)

type Props = { kind: 'bill' | 'debt' | 'loan'; id: string; visible: boolean; onClose: () => void };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULLY_PAID_ASK = 'Yes: it stops showing as due. No: the next month stays due. To skip this question, fill in "Pay at least" in Edit.';

const num = (v: unknown) => (typeof v === 'number' ? v : 0);
function shortDate(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d.getTime()) ? iso : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

// What a loan asks for now: what's left of the oldest open payment, never more than what's
// left on the loan.
export function loanAsk(loan: Loan) {
  const total = num(loan.totalAmount);
  const monthly = num(loan.expectedPayment);
  const paid = (loan.actualPayments || []).reduce((s, p) => s + num(p.actual), 0);
  const left = loan.direction === 'lent' ? Math.max(0, total - paid) : loanOutstandingBalance(loan);
  // Cath 2026-10-27 ("warn and count what I've actually paid in total"): a smaller payment
  // counts toward the oldest open one, which stays open until the rest is paid.
  const cov = loanCoverage(loan, todayISO());
  const dueNow = cov.leftForNext > 0 ? cov.leftForNext : monthly;
  return { total, monthly, paid, left, cov, dueNow, payAmount: monthly > 0 ? Math.min(dueNow, left || dueNow) : left };
}

export function useSavePayment() {
  const { saveModel } = useData();
  return async (next: HouseholdModel, savedLabel?: string) => {
    try {
      await saveModel(next);
      if (savedLabel) showLeafTick(savedLabel);
      return true;
    } catch {
      Alert.alert(...alertNotSaved('this payment'));
      return false;
    }
  };
}

// B-139 (Cath, 2026-12-24): ends a repeating debt. Always on the newest data.
export function useFinishDebt(id: string) {
  const { model, getModel } = useData();
  const save = useSavePayment();
  return (body: string) =>
    Alert.alert('Is this debt fully paid now?', body, [
      { text: 'No, still paying', style: 'cancel' },
      {
        text: 'Yes, fully paid',
        onPress: () => {
          const latest = getModel() ?? model;
          if (latest) save({ ...latest, debts: latest.debts.map((d) => (d.id === id ? finishDebt(d) : d)) }, 'Paid off');
        },
      },
    ]);
}

export default function PayNowSheet({ kind, id, visible, onClose }: Props) {
  const { model } = useData();
  if (!model) return null;
  if (kind === 'loan') {
    const loan = (model.loans || []).find((l) => l.id === id);
    return loan ? <LoanPay loan={loan} model={model} visible={visible} onClose={onClose} /> : null;
  }
  const rec = kind === 'bill' ? model.bills.find((b) => b.id === id) : model.debts.find((d) => d.id === id);
  return rec ? <CyclePay kind={kind} rec={rec} model={model} visible={visible} onClose={onClose} /> : null;
}

function CyclePay({ kind, rec: shown, model: shownModel, visible, onClose }: { kind: 'bill' | 'debt'; rec: Bill | Debt; model: HouseholdModel; visible: boolean; onClose: () => void }) {
  const { getModel } = useData();
  const save = useSavePayment();
  const id = shown.id;
  const askFullyPaid = useFinishDebt(id);
  const name = kind === 'bill' ? (shown as Bill).name || 'Untitled bill' : (shown as Debt).creditorOrPerson || 'Debt';
  // Cath, 2026-10-27 (canvas P2): a regular payment (not a bill) is sent, not paid.
  const regular = kind === 'bill' && !!(shown as Bill).regular;
  const cur = currentCycle(shown);
  const amount = num(cur?.amountDue);
  // Debts: the least to pay this time (minimum + anything carried over).
  const minDue = kind === 'debt' ? minimumDue(shown, cur) : amount;
  const dueISO = cur?.dueDate || '';

  // The newest data, not what was on screen when the sheet opened (another phone may have
  // changed something meanwhile). Falls back to what's shown.
  function newest(): { model: HouseholdModel; rec: Bill | Debt } {
    const latest = getModel() ?? shownModel;
    const list: (Bill | Debt)[] = kind === 'bill' ? latest.bills : latest.debts;
    return { model: latest, rec: list.find((r) => r.id === id) ?? shown };
  }
  const put = (m: HouseholdModel, next: Bill | Debt): HouseholdModel =>
    kind === 'bill' ? { ...m, bills: m.bills.map((b) => (b.id === id ? (next as Bill) : b)) } : { ...m, debts: m.debts.map((d) => (d.id === id ? (next as Debt) : d)) };

  return (
    <PayFromSheet
      visible={visible}
      onClose={onClose}
      title={regular ? `Send ${name}` : `Pay ${name}`}
      amount={kind === 'debt' ? minDue : amount}
      direction="out"
      model={shownModel}
      initial={cur?.paymentMethod}
      confirmLabel={regular ? 'Sent' : 'Pay'}
      editableAmount={kind === 'debt'}
      fullAmount={amount}
      minimumAmount={minDue}
      partOption={kind === 'bill' ? { name, repeats: (shown as Bill).recurringType !== 'onetime' } : undefined}
      dueText={dueISO ? `Paying the ${shortDate(dueISO)} ${kind === 'bill' ? 'bill' : 'payment'}` : undefined}
      withReceipt
      onConfirm={async (pm, paidAmount, lateFee, date, takeOff, fee, receiptPhoto) => {
        onClose();
        const { model, rec } = newest();
        const ends = kind === 'debt' && lateFee <= 0 ? paysOffDebt(rec as Debt, paidAmount) : 'no';
        // Cath 2026-10-27 (canvas I1 "Every month"): money into an investment. The
        // investment gets it (from this account: a move, not spending); the regular
        // payment is kept as sent in its history only, so nothing counts twice.
        if (kind === 'bill' && (rec as Bill).investmentId) {
          const invId = (rec as Bill).investmentId as string;
          const entryId = makeId('invx');
          const feeTxnId2 = fee > 0 ? makeId('txn') : undefined;
          // Review 10-27: the fee is kept with it, so Undo removes the fee entry too.
          const nextBill = markPaid(rec, undefined, date, paidAmount, 0, { recordedOnly: true, receiptPhoto, investEntryId: entryId, feePaid: fee, feeTxnId: feeTxnId2 });
          let m2: HouseholdModel = withEntry(put(model, nextBill), invId, { id: entryId, date, type: 'add', amount: paidAmount, paymentMethod: pm, createdAt: Date.now() });
          m2 = withFeeEntry(m2, { amount: fee, label: name, date, paymentMethod: pm, id: feeTxnId2 });
          if (takeOff) m2 = takeOffSavedBalance(m2, pm, paidAmount + fee);
          save(m2, 'Sent');
          return;
        }
        const feeTxnId = fee > 0 ? makeId('txn') : undefined;
        const next =
          kind === 'debt'
            ? markPaid(rec, pm, date, paidAmount, lateFee, { feePaid: fee, feeTxnId, receiptPhoto, finish: ends === 'yes' })
            : markPaid(rec, pm, date, paidAmount, 0, { feePaid: fee, feeTxnId, receiptPhoto });
        // Cath 2026-10-27 (canvas R4): a fee paid with it is its own Fees entry.
        let updated = withFeeEntry(put(model, next), { amount: fee, label: name, date, paymentMethod: pm, id: feeTxnId });
        if (takeOff) updated = takeOffSavedBalance(updated, pm, paidAmount + fee);
        const ok = await save(updated, regular ? 'Sent' : ends === 'yes' ? 'Paid off' : paidAmount < amount ? 'Part paid' : 'Paid');
        if (ok && ends === 'unsure') askFullyPaid(FULLY_PAID_ASK);
      }}
      // "Just record it": kept in History as paid, no account, nothing else changes.
      onRecord={async (paidAmount, fee, date, receiptPhoto) => {
        onClose();
        const { model, rec } = newest();
        const ends = kind === 'debt' ? paysOffDebt(rec as Debt, paidAmount) : 'no';
        const invId = kind === 'bill' ? (rec as Bill).investmentId : undefined;
        const entryId = invId ? makeId('invx') : undefined;
        let updated = put(model, markPaid(rec, undefined, date, paidAmount, 0, { recordedOnly: true, feePaid: fee, receiptPhoto, investEntryId: entryId, finish: ends === 'yes' }));
        // Into an investment, no account: only the investment changes.
        if (invId && entryId) updated = withEntry(updated, invId, { id: entryId, date, type: 'add', amount: paidAmount, createdAt: Date.now() });
        const ok = await save(updated, 'Recorded');
        if (ok && ends === 'unsure') askFullyPaid(FULLY_PAID_ASK);
      }}
    />
  );
}

function LoanPay({ loan, model: shownModel, visible, onClose }: { loan: Loan; model: HouseholdModel; visible: boolean; onClose: () => void }) {
  const { getModel } = useData();
  const save = useSavePayment();
  const lent = loan.direction === 'lent';
  const { monthly, cov, dueNow, payAmount } = loanAsk(loan);
  const openText = cov.nextOpen ? shortDate(cov.nextOpen) : '';
  const lastPaid = [...(loan.actualPayments || [])].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const shortNote = (amt: number): string | undefined => {
    if (!(monthly > 0) || !cov.nextOpen || !(amt > 0) || amt >= dueNow - 0.005) return undefined;
    const rest = formatPeso(Math.round((dueNow - amt) * 100) / 100);
    return `${formatPeso(amt)} is less than the ${formatPeso(dueNow)} ${cov.paidTowardNext > 0 ? 'still due' : 'due'} for ${openText}. It counts toward it, and the ${openText} payment stays open until the other ${rest} is ${lent ? 'received' : 'paid'}.`;
  };
  const newest = () => getModel() ?? shownModel;
  // Cath, 2026-10-27 (canvas R4): the amount typed in is the one logged (it used to always
  // be the monthly amount), with an optional fee, or "Just record it" (no account).
  function logPayment(pm: PaymentMethod, amountPaid?: number, _lateFee?: number, date: string = todayISO(), takeOff = false, fee = 0, receiptPhoto?: string) {
    const paidNow = typeof amountPaid === 'number' && amountPaid > 0 ? amountPaid : payAmount;
    if (paidNow <= 0) return;
    onClose();
    // Shared with Edit loan (H-50 D2): paymentEdit.withLoanPayment.
    save(withLoanPayment(newest(), loan.id, { pm, amount: paidNow, date, takeOff, fee, receipt: receiptPhoto }).model, lent ? 'Received' : 'Paid');
  }
  function recordPayment(amountPaid: number, fee: number, date: string, receiptPhoto?: string) {
    if (amountPaid <= 0) return;
    onClose();
    save(withLoanPayment(newest(), loan.id, { amount: amountPaid, date, fee, receipt: receiptPhoto, recordedOnly: true }).model, 'Recorded');
  }
  return (
    <PayFromSheet
      visible={visible}
      onClose={onClose}
      title={lent ? 'Money received' : `Pay ${loan.name || 'loan'}`}
      amount={payAmount}
      dueText={openText ? `${lent ? 'For' : 'Paying'} the ${openText} payment${cov.paidTowardNext > 0 ? ` (${formatPeso(cov.paidTowardNext)} already paid)` : ''}` : undefined}
      amountNote={shortNote}
      direction={lent ? 'in' : 'out'}
      model={shownModel}
      initial={lastPaid?.paymentMethod}
      confirmLabel={lent ? 'Received' : 'Pay'}
      withReceipt
      onConfirm={logPayment}
      onRecord={recordPayment}
    />
  );
}
