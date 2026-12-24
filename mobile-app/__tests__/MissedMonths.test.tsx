import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// B-149 (Cath, 2026-12-24, mockup missed-months A): a bill missed for months lists every one, with
// Not owed beside each missed one and Put back in History.
let mockSaved: any = null;
let mockModel: any;
let mockParams: any = {};
const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/authFirebase', () => ({ getCurrentFirebaseUser: () => null }));
jest.mock('../src/sessions', () => ({ ...jest.requireActual('../src/sessions'), subscribeToUserDevices: () => () => {} }));
jest.mock('../src/pushNotifications', () => ({ ...jest.requireActual('../src/pushNotifications'), rescheduleBillNotifications: async () => {} }));
jest.mock('../src/DataContext', () => ({
  // Pages beside the one showing stay quiet in the app; here they just draw.
  QuietWhenHidden: ({ children }: any) => children,
  useData: () => ({
    model: mockModel, getModel: () => mockModel, saveModel: async (m: any) => { mockSaved = m; }, isLinked: false, username: 'cath',
    storageUsed: 0, pendingChanges: 0, verifyPassword: async () => true, changePassword: async () => ({}), getHouseholdKey: () => null,
    isOnline: true, guest: false, refreshModel: async () => 'up_to_date',
  }),
  withTimeout: (p: any) => p,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), setOptions: jest.fn(), addListener: () => () => {}, goBack: jest.fn(), push: jest.fn(), getState: () => ({ routes: [] }) }),
  useRoute: () => ({ name: 'X', params: mockParams }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));


const iso = (n: number) => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};
const named = (s: string) => new RegExp(`^${new Date(s + 'T00:00:00').toLocaleDateString('en-US', { month: 'long' })}`);

// Due on the 1st, unpaid since two months ago: this month's is due today or already missed.
function setUp(kind: 'bill' | 'debt', more: any = {}) {
  const m: any = defaultModel();
  m.balanceAccounts = { ...m.balanceAccounts, cash: [{ id: 'c1', name: 'Cash', amount: 20000 }] };
  const rec = { id: 'b1', name: 'House', creditorOrPerson: 'House', category: '', recurringType: 'monthly', dueDate: { day: '1' }, notes: '', owner: 'shared', cycles: [{ id: 'old', dueDate: iso(-2), amountDue: 2300, amountPaid: '', paidDate: '', notes: '' }], ...more };
  m.bills = kind === 'bill' ? [rec] : [];
  m.debts = kind === 'debt' ? [rec] : [];
  m.loans = [];
  mockModel = m;
  mockSaved = null;
  mockParams = { kind, id: 'b1' };
}
async function draw(screen = 'PayDetailScreen') {
  const Screen = require(`../src/screens/${screen}`).default;
  const s = render(<ThemeProvider><Screen /></ThemeProvider>);
  await act(async () => {});
  return s;
}
let asked: any[] = [];
beforeEach(() => { asked = []; jest.spyOn(Alert, 'alert').mockImplementation((...a: any[]) => { asked.push(a); }); });

test.each(['bill', 'debt'] as const)('B-149: a %s lists every missed month, and Not owed takes one off after asking', async (kind) => {
  setUp(kind);
  const s = await draw();
  expect(s.getAllByText('₱6,900.00').length).toBe(1);
  expect(s.getByText('3 unpaid months')).toBeTruthy();
  expect(within(s.getByTestId('pay-detail-mark-paid')).getByText(/₱2,300\.00$/)).toBeTruthy();
  const list = within(s.getByTestId('unpaid-rounds'));
  for (const n of [-2, -1, 0]) expect(list.getByText(named(iso(n)))).toBeTruthy();

  fireEvent.press(s.getByTestId(`not-owed-${iso(-1)}`));
  expect(mockSaved).toBeNull(); // asks first
  await act(async () => { asked[0][2].find((b: any) => b.text === 'Not owed').onPress(); });
  mockModel = mockSaved;
  s.unmount();
  const after = await draw();
  expect(after.getByText('2 unpaid months')).toBeTruthy();
  expect(after.getByText('₱4,600.00')).toBeTruthy();
  expect(after.queryByTestId(`not-owed-${iso(-1)}`)).toBeNull();

  await act(async () => { fireEvent.press(after.getByTestId(`put-back-${iso(-1)}`)); });
  mockModel = mockSaved;
  after.unmount();
  expect((await draw()).getByText('3 unpaid months')).toBeTruthy();
});

test('B-149: a bill with nothing missed has no list and no Not owed', async () => {
  setUp('bill', { cycles: [{ id: 'next', dueDate: iso(1), amountDue: 2300, amountPaid: '', paidDate: '', notes: '' }] });
  const s = await draw();
  expect(s.queryByTestId('unpaid-rounds')).toBeNull();
  expect(within(s.getByTestId('pay-detail-mark-paid')).getByText('Pay')).toBeTruthy();
});

test('B-149: a debt with "Pay at least" shows the minimums together, of the whole debt', async () => {
  setUp('debt', { minPayment: 1000, cycles: [{ id: 'old', dueDate: iso(-2), amountDue: 9000, amountPaid: '', paidDate: '', notes: '' }] });
  const s = await draw();
  expect(s.getByText('₱3,000.00')).toBeTruthy();
  expect(s.getByText('of ₱9,000.00')).toBeTruthy();
});

test('B-149: the Bills and Debts lists say how many are unpaid', async () => {
  setUp('bill');
  expect((await draw('BillsScreen')).getByText('3 unpaid, ₱6,900')).toBeTruthy();
  setUp('debt');
  expect((await draw('DebtsScreen')).getByText('3 unpaid, ₱6,900')).toBeTruthy();
});

// B-150 (Cath: "Every 2 weeks, never adds up"): the switch on the form, saved both ways.
test.each(['bill', 'debt'] as const)('B-150: "Missed ones add up" switched off on a %s owes only the latest', async (kind) => {
  const Screen = require(`../src/screens/${kind === 'bill' ? 'BillsScreen' : 'DebtsScreen'}`).default;
  const list = (m: any) => (kind === 'bill' ? m.bills : m.debts);
  const flip = async () => {
    const f = render(<ThemeProvider><Screen formOnly {...(kind === 'bill' ? { openBillId: 'b1' } : { openDebtId: 'b1' })} onFormClosed={() => {}} /></ThemeProvider>);
    await act(async () => {});
    fireEvent(f.getByTestId('missed-add-up'), 'valueChange', !!list(mockModel)[0].oneAtATime);
    await act(async () => { fireEvent.press(f.getByText('Save')); });
    f.unmount();
    mockModel = mockSaved;
  };
  setUp(kind);
  await flip();
  expect(list(mockSaved)[0]).toMatchObject({ oneAtATime: true, cycles: [{ id: 'old', dueDate: iso(-2) }] });
  const one = await draw();
  expect(one.queryByText('3 unpaid months')).toBeNull();
  expect(one.queryByText('₱6,900.00')).toBeNull();
  expect(one.getAllByText('₱2,300.00').length).toBeGreaterThan(0);
  one.unmount();
  // On again: all three are owed again.
  await flip();
  expect(list(mockSaved)[0].oneAtATime).toBeUndefined();
  expect((await draw()).getByText('3 unpaid months')).toBeTruthy();
});

test('B-150: the switch is only there for something that repeats and is not a subscription', async () => {
  const Screen = require('../src/screens/BillsScreen').default;
  for (const more of [{ recurringType: 'onetime', dueDate: { date: iso(0) } }, { isSubscription: true }]) {
    setUp('bill', more);
    const f = render(<ThemeProvider><Screen formOnly openBillId="b1" onFormClosed={() => {}} /></ThemeProvider>);
    await act(async () => {});
    expect(f.getByText('Save')).toBeTruthy();
    expect(f.queryByTestId('missed-add-up')).toBeNull();
    f.unmount();
  }
});

test('an every-2-weeks bill says so on its page, not "Every biweekly"', async () => {
  setUp('bill', { recurringType: 'custom', customFreq: 'biweekly', customStartDate: iso(-2), dueDate: {} });
  expect((await draw()).getByText('Every 2 weeks')).toBeTruthy();
});
