import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// H-100 (Cath, 2026-12-10, mockup review-account B): Looks right on a row with no account
// did nothing to any balance. Now the card shows "Pick one", Looks right waits for an account,
// the list sets it, "Just record it" keeps it with none, and Approve all skips those rows.
let mockModel: any;
const mockSave = jest.fn(async (m: any) => { mockModel = m; });
let mockOptions: any = {};
jest.mock('../src/DataContext', () => ({ useData: () => ({ model: mockModel, saveModel: (m: any) => mockSave(m) }) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), setOptions: (o: any) => { mockOptions = o; } }),
}));

function household() {
  const m: any = defaultModel();
  m.balanceAccounts = { ...m.balanceAccounts, asOfDate: '2026-12-01', asOfAt: 1, cash: [], credit: [],
    debit: [{ id: 'g1', name: 'Gcash', amount: 150 }, { id: 'g2', name: 'Gcash', amount: 2000, last4: '5609' }] };
  m.manualTransactions = [
    { id: 'a', date: '2026-12-09', label: 'Send Money', amount: 747, direction: 'out', owner: 'shared', category: 'Food', needsReview: true, reviewWhy: 'Added by Claude, no account picked' },
    { id: 'b', date: '2026-12-08', label: 'Tap to Pay', amount: 110, direction: 'out', owner: 'shared', category: 'Food', needsReview: true, reviewWhy: 'Added by Claude', paymentMethod: { type: 'debit', accountId: 'g2' } },
  ];
  return m;
}

const draw = async () => {
  const Screen = require('../src/screens/ReviewScreen').default;
  const view = render(<ThemeProvider><Screen /></ThemeProvider>);
  await act(async () => {});
  return { redraw: async () => { view.rerender(<ThemeProvider><Screen /></ThemeProvider>); await act(async () => {}); } };
};
const txn = (id: string) => mockModel.manualTransactions.find((t: any) => t.id === id);

beforeEach(() => {
  mockModel = household();
  mockSave.mockClear();
});

test('a row with no account says Pick one and Looks right waits; one with an account is one tap', async () => {
  await draw();
  expect(screen.getByText('Pick one ›')).toBeTruthy();
  expect(screen.getByTestId('review-ok-a').props.accessibilityState.disabled).toBe(true);
  fireEvent.press(screen.getByTestId('review-ok-a'));
  expect(mockSave).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(screen.getByTestId('review-ok-b')));
  expect(txn('b').needsReview).toBeUndefined();
});

test('Pick one opens the account list; picking sets the account, then Looks right confirms it', async () => {
  const { redraw } = await draw();
  fireEvent.press(screen.getByTestId('review-account-a'));
  expect(screen.getByTestId('review-account-list')).toBeTruthy();
  expect(screen.getByText('Which account?')).toBeTruthy();
  await act(async () => fireEvent.press(screen.getByTestId('account-row-g2')));
  expect(txn('a').paymentMethod).toEqual({ type: 'debit', accountId: 'g2' });
  expect(txn('a').needsReview).toBe(true);
  await redraw();
  expect(screen.queryByText('Pick one ›')).toBeNull();
  expect(screen.getByTestId('review-ok-a').props.accessibilityState.disabled).toBe(false);
  await act(async () => fireEvent.press(screen.getByTestId('review-ok-a')));
  expect(txn('a').needsReview).toBeUndefined();
});

test('Just record it confirms the row with no account', async () => {
  await draw();
  fireEvent.press(screen.getByTestId('review-account-a'));
  await act(async () => fireEvent.press(screen.getByTestId('review-just-record')));
  expect(txn('a').needsReview).toBeUndefined();
  expect(txn('a').paymentMethod).toBeUndefined();
});

test('a back-dated row asks "It isn\'t included" in the list', async () => {
  mockModel.balanceAccounts.asOfDate = '2026-12-10';
  await draw();
  fireEvent.press(screen.getByTestId('review-account-a'));
  fireEvent.press(screen.getByTestId('review-takeoff'));
  await act(async () => fireEvent.press(screen.getByTestId('account-row-g2')));
  expect(txn('a').offSaved).toBe(true);
});

test('Approve all skips rows with no account and says how many are left', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await draw();
  const { getByText } = render(<ThemeProvider>{mockOptions.headerRight()}</ThemeProvider>);
  await act(async () => fireEvent.press(getByText('Approve all')));
  expect(txn('b').needsReview).toBeUndefined();
  expect(txn('a').needsReview).toBe(true);
  expect(alert.mock.calls[0][0]).toBe('1 still needs an account');
  alert.mockRestore();
});
