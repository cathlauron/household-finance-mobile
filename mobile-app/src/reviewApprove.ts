import { takeOffForTxn } from './backDated';
import type { HouseholdModel, ManualTransaction, PaymentMethod } from './types';

// H-100 (Cath, 2026-12-10 "ask for account first"; look A picked 2026-12-23): a row on To review
// with no account used to be accepted anyway, so no balance ever changed. Now an account is
// asked for first; "Just record it" is the way to say no balance should change.

// No account, or one that has been removed since. (Old cash entries with no account named count
// against the first cash account, so those have one.)
export function missingAccount(model: HouseholdModel, t: ManualTransaction): boolean {
  const pm = t.paymentMethod;
  if (pm?.type === 'cash' && !pm.accountId) return !model.balanceAccounts.cash.length;
  return !pm?.accountId || !(model.balanceAccounts[pm.type] || []).some((a) => a.id === pm.accountId);
}

const accepted = (t: ManualTransaction): ManualTransaction => {
  const { needsReview: _n, reviewWhy: _w, ...rest } = t;
  return rest;
};

// "Looks right" on a row that has its account, and "Approve all". Rows without one are never
// accepted here: `left` says how many still need it.
export function approveRows(model: HouseholdModel, ids: string[]): { model: HouseholdModel; approved: number; left: number } {
  const set = new Set(ids);
  let approved = 0;
  let left = 0;
  const manualTransactions = (model.manualTransactions || []).map((t) => {
    if (!set.has(t.id) || !t.needsReview) return t;
    if (missingAccount(model, t)) {
      left += 1;
      return t;
    }
    approved += 1;
    return accepted(t);
  });
  return { model: approved ? { ...model, manualTransactions } : model, approved, left };
}

// The account was picked (pm), or "Just record it" (null). `takeOff`: dated before the balances
// were last typed in, and not included in them.
export function approveWithAccount(model: HouseholdModel, id: string, pm: PaymentMethod | null, takeOff = false): HouseholdModel {
  const next: HouseholdModel = {
    ...model,
    manualTransactions: (model.manualTransactions || []).map((t) => {
      if (t.id !== id) return t;
      const { paymentMethod: _old, ...rest } = accepted(t);
      return pm ? { ...rest, paymentMethod: pm } : rest;
    }),
  };
  return pm && takeOff ? takeOffForTxn(next, id) : next;
}
