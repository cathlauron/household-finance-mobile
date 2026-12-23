import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// H-100 (Cath, 2026-12-10 "ask for account first"; look A, 2026-12-23): "Looks right" accepted a
// Claude row with no account, so no balance changed.
let mockModel: any;
let mockHeader: any;
const mockToast = jest.fn();
const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/authFirebase', () => ({ getCurrentFirebaseUser: () => null }));
jest.mock('../src/components/SavedToast', () => ({ showSaved: (...a: any[]) => mockToast(...a) }));
jest.mock('../src/DataContext', () => ({
  useData: () => {
    const [, again] = require('react').useState(0);
    return { model: mockModel, getModel: () => mockModel, saveModel: async (m: any) => { mockModel = m; again((n: number) => n + 1); } };
  },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), setOptions: (o: any) => { mockHeader = o.headerRight; }, getState: () => ({ routes: [] }), getParent: () => null }),
}));

const row = (id: string, more = {}) => ({ id, date: '2026-12-09', label: `Row ${id}`, amount: 747, direction: 'out', owner: 'shared', category: 'Food', needsReview: true, reviewWhy: 'Added by Claude, no account picked', ...more });
function setup(rows: any[], asOfDate = '2026-12-01') {
  mockModel = defaultModel();
  mockModel.balanceAccounts.asOfDate = asOfDate;
  mockModel.balanceAccounts.debit = [{ id: 'g', name: 'Gcash', amount: 2000, last4: '5609' }];
  mockModel.manualTransactions = rows;
  mockToast.mockClear();
  const Review = require('../src/screens/ReviewScreen').default;
  render(<ThemeProvider><Review /></ThemeProvider>);
}
const txn = (id: string) => mockModel.manualTransactions.find((t: any) => t.id === id);
const press = async (el: any) => { await act(async () => { fireEvent.press(el); }); };
const balance = () => require('../src/balanceProjection').accountCurrentBalance(mockModel, 'debit', mockModel.balanceAccounts.debit[0]);

test('no account: Looks right asks first, and picking one accepts it and moves the balance', async () => {
  setup([row('a')]);
  await press(screen.getByText('Looks right'));
  expect(txn('a').needsReview).toBe(true);
  expect(screen.getByText('Which account?')).toBeTruthy();
  // Two accounts can share a name: the last 4 digits tell them apart.
  expect(screen.getByText('Debit · •••• 5609')).toBeTruthy();
  await press(screen.getByTestId('account-row-g'));
  expect(txn('a').needsReview).toBeUndefined();
  expect(txn('a').paymentMethod).toEqual({ type: 'debit', accountId: 'g' });
  expect(balance()).toBe(1253);
  expect(mockToast.mock.calls[0][0]).toBe('Row a is on Gcash •••• 5609. ₱2,000.00 → ₱1,253.00');
});

test('Just record it: accepted with no account and no balance change', async () => {
  setup([row('a')]);
  await press(screen.getByText('Looks right'));
  await press(screen.getByTestId('review-just-record'));
  expect(txn('a').needsReview).toBeUndefined();
  expect(txn('a').paymentMethod).toBeUndefined();
  expect(balance()).toBe(2000);
});

test('with an account: one tap, as before', async () => {
  setup([row('a', { paymentMethod: { type: 'debit', accountId: 'g' } })]);
  await press(screen.getByText('Looks right'));
  expect(txn('a').needsReview).toBeUndefined();
  expect(screen.queryByText('Which account?')).toBeNull();
});

test('Approve all never accepts a row with no account (or a removed one)', async () => {
  setup([row('a'), row('b', { paymentMethod: { type: 'debit', accountId: 'g' } }), row('c', { paymentMethod: { type: 'debit', accountId: 'gone' } })]);
  await act(async () => { mockHeader().props.onPress(); });
  expect(txn('b').needsReview).toBeUndefined();
  expect(txn('a').needsReview).toBe(true);
  expect(txn('c').needsReview).toBe(true);
  expect(mockToast.mock.calls[0][0]).toBe('1 approved. 2 still need an account.');
});

test('dated before the balances were typed in: asks, and only then takes it off', async () => {
  setup([row('a')], '2026-12-20');
  await press(screen.getByText('Looks right'));
  await press(screen.getByTestId('review-takeoff'));
  await press(screen.getByTestId('account-row-g'));
  expect(balance()).toBe(1253);
  expect(txn('a').offSaved).toBe(true);
});

test("Home's eye is on: the note says where it went, with no balances", async () => {
  const { hideAmountsNow } = require('../src/hideAmounts');
  setup([row('a')]);
  await act(async () => { hideAmountsNow(); });
  await press(screen.getByText('Looks right'));
  await press(screen.getByTestId('account-row-g'));
  expect(mockToast.mock.calls[0][0]).toBe('Row a is on Gcash •••• 5609.');
});
