// H-100 (Cath, 2026-12-10, mockup review-account B): on To review, a row with no account
// can't be confirmed until an account is picked (or "Just record it"). Picking an account
// sets it on the row; a row dated before the balances were last typed in only comes off the
// balance when "It isn't included" is ticked (H-77). "Approve all" skips rows with no account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultModel } from '../src/defaultModel.ts';
import { needsAccount, setReviewAccount, approveReviewed, recordReviewedOnly } from '../src/reviewAccount.ts';
import { accountCurrentBalance } from '../src/balanceProjection.ts';

function model() {
  const m = defaultModel();
  m.balanceAccounts = { ...m.balanceAccounts, asOfDate: '2026-12-08', asOfAt: 1, cash: [], credit: [],
    debit: [{ id: 'g1', name: 'Gcash', amount: 150 }, { id: 'g2', name: 'Gcash', amount: 2000, last4: '5609' }] };
  m.manualTransactions = [
    { id: 'claude-a', date: '2026-12-09', label: 'Send Money', amount: 747, direction: 'out', owner: 'shared', needsReview: true, reviewWhy: 'Added by Claude, no account picked' },
    { id: 'claude-b', date: '2026-12-08', label: 'Tap to Pay', amount: 110, direction: 'out', owner: 'shared', needsReview: true, reviewWhy: 'Added by Claude', paymentMethod: { type: 'debit', accountId: 'g2' } },
    { id: 'claude-c', date: '2026-12-07', label: 'Food', amount: 560, direction: 'out', owner: 'shared', needsReview: true, reviewWhy: 'Added by Claude, no account picked' },
  ];
  return m;
}
const g2 = (m) => accountCurrentBalance(m, 'debit', m.balanceAccounts.debit[1]);
const txn = (m, id) => m.manualTransactions.find((t) => t.id === id);

test('a row with no account (or a removed one) needs an account; one with an account does not', () => {
  const m = model();
  assert.equal(needsAccount(m, txn(m, 'claude-a')), true);
  assert.equal(needsAccount(m, txn(m, 'claude-b')), false);
  assert.equal(needsAccount(m, { ...txn(m, 'claude-b'), paymentMethod: { type: 'debit', accountId: 'gone' } }), true);
});

test('picking an account sets it, keeps the row to review, and the balance follows', () => {
  const m = model();
  const before = g2(m);
  const next = setReviewAccount(m, 'claude-a', { type: 'debit', accountId: 'g2' }, false);
  assert.deepEqual(txn(next, 'claude-a').paymentMethod, { type: 'debit', accountId: 'g2' });
  assert.equal(txn(next, 'claude-a').needsReview, true, 'Looks right still confirms it');
  assert.equal(txn(next, 'claude-a').reviewWhy, 'Added by Claude');
  assert.equal(g2(next), before - 747);
});

test('a back-dated row only comes off the balance when "It isn\'t included" is ticked', () => {
  const m = model();
  const before = g2(m);
  assert.equal(g2(setReviewAccount(m, 'claude-c', { type: 'debit', accountId: 'g2' }, false)), before);
  const ticked = setReviewAccount(m, 'claude-c', { type: 'debit', accountId: 'g2' }, true);
  assert.equal(g2(ticked), before - 560);
  assert.equal(txn(ticked, 'claude-c').offSaved, true);
  // Picking another account moves it: the first one gets it back.
  const moved = setReviewAccount(ticked, 'claude-c', { type: 'debit', accountId: 'g1' }, true);
  assert.equal(g2(moved), before);
});

test('Approve all confirms only rows that have an account; Just record it confirms with none', () => {
  const m = model();
  const { model: next, skipped } = approveReviewed(m, ['claude-a', 'claude-b', 'claude-c']);
  assert.equal(skipped, 2);
  assert.equal(txn(next, 'claude-b').needsReview, undefined);
  assert.equal(txn(next, 'claude-a').needsReview, true);
  const rec = recordReviewedOnly(next, 'claude-a');
  assert.equal(txn(rec, 'claude-a').needsReview, undefined);
  assert.equal(txn(rec, 'claude-a').paymentMethod, undefined);
});
