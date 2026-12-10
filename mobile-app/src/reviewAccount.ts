// H-100 (Cath, 2026-12-10, mockup review-account, option B): on To review, a row with no
// account shows "Pick one" and can't be confirmed until an account is picked, or "Just record
// it" keeps it with no account and no balance change. Rows that have an account: one tap, as
// before. A row dated before the balances were last typed in asks "It isn't included, take it
// off my balance" (H-77, backDated.ts), the same as the transaction form.
import { isBackDated, putBackForTxn, takeOffForTxn } from './backDated';
import type { HouseholdModel, ManualTransaction, PaymentMethod } from './types';

const NO_ACCOUNT = ', no account picked';

export function needsAccount(model: HouseholdModel, t: ManualTransaction): boolean {
  const pm = t.paymentMethod;
  if (!pm || !pm.accountId) return true;
  return !(model.balanceAccounts?.[pm.type] || []).some((a) => a.id === pm.accountId);
}

function change(model: HouseholdModel, id: string, fn: (t: ManualTransaction) => ManualTransaction): HouseholdModel {
  return { ...model, manualTransactions: (model.manualTransactions || []).map((t) => (t.id === id ? fn(t) : t)) };
}

// Sets the account on a row still to review (it stays to review: Looks right confirms it).
export function setReviewAccount(model: HouseholdModel, id: string, pm: PaymentMethod, takeOff: boolean): HouseholdModel {
  const t = (model.manualTransactions || []).find((x) => x.id === id);
  if (!t) return model;
  let next = putBackForTxn(model, id); // an earlier pick taken off a saved balance goes back first
  next = change(next, id, (x) => ({
    ...x,
    paymentMethod: pm,
    ...(x.reviewWhy ? { reviewWhy: x.reviewWhy.replace(NO_ACCOUNT, '') } : {}),
  }));
  if (takeOff && isBackDated(next, t.date)) next = takeOffForTxn(next, id);
  return next;
}

const accept = (t: ManualTransaction): ManualTransaction => {
  const { needsReview: _n, reviewWhy: _w, ...rest } = t;
  return rest;
};

// "Looks right" / "Approve all": confirms the rows that have an account; the rest are skipped.
export function approveReviewed(model: HouseholdModel, ids: string[]): { model: HouseholdModel; skipped: number } {
  const want = new Set(ids);
  let skipped = 0;
  const manualTransactions = (model.manualTransactions || []).map((t) => {
    if (!want.has(t.id)) return t;
    if (needsAccount(model, t)) {
      skipped += 1;
      return t;
    }
    return accept(t);
  });
  return { model: { ...model, manualTransactions }, skipped };
}

// "Just record it": confirmed with no account, so no balance changes.
export function recordReviewedOnly(model: HouseholdModel, id: string): HouseholdModel {
  return change(model, id, accept);
}
