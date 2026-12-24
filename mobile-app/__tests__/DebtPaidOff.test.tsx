import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';
import { finishDebt, markPaid } from '../src/billPayments';

// B-139 (Cath, 2026-12-24): paying the full amount ends a repeating debt; a part payment keeps
// it due; with no "Pay at least" the app asks "Is this debt fully paid now?".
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
    model: mockModel, getModel: () => mockModel, saveModel: async (m: any) => { mockSaved = m; mockModel = m; }, isLinked: false, username: 'cath',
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



const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
function monthsAgo(n: number, day = 16) {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n); d.setDate(day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const short = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function draw() {
  const Screen = require('../src/screens/PayDetailScreen').default;
  return render(<ThemeProvider><Screen /></ThemeProvider>);
}



const CASH = { type: 'cash', accountId: 'c1' } as any;
function setUp(more: any = {}) {
  const m: any = defaultModel();
  m.balanceAccounts = { ...m.balanceAccounts, cash: [{ id: 'c1', name: 'Cash', amount: 20000 }] };
  m.debts = [{ id: 'd1', creditorOrPerson: 'BillEase', category: '', recurringType: 'monthly', dueDate: { day: '16' }, notes: '', owner: 'shared', minPayment: 1000,
    cycles: [{ id: 'c', dueDate: monthsAgo(-1), amountDue: 5000, amountPaid: '', paidDate: '', notes: '', paymentMethod: CASH }], ...more }];
  mockModel = m;
  mockSaved = null;
  mockParams = { kind: 'debt', id: 'd1' };
}
async function pay(amount?: 'full') {
  const s = draw();
  await act(async () => {});
  await act(async () => { fireEvent.press(s.getByTestId('pay-detail-mark-paid')); });
  if (amount) await act(async () => { fireEvent.press(s.getByTestId('pay-amount-due')); });
  await act(async () => { fireEvent.press(s.getByTestId('pay-from-confirm')); });
  return s;
}
const unpaid = () => mockSaved.debts[0].cycles.filter((c: any) => c.amountPaid === '');
let alert: jest.SpyInstance;
beforeEach(() => { alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); });
afterEach(() => alert.mockRestore());

test('the full amount: finished, without a question', async () => {
  setUp();
  await pay('full');
  expect(alert).not.toHaveBeenCalled();
  expect(unpaid()).toHaveLength(0);
  expect(mockSaved.debts[0].finished).toBeTruthy();
});

test('the monthly amount: still due next month, without a question', async () => {
  setUp();
  await pay();
  expect(alert).not.toHaveBeenCalled();
  expect(mockSaved.debts[0].finished).toBeUndefined();
  expect(unpaid()).toHaveLength(1);
});

test('only one amount saved: asks; "Yes, fully paid" finishes it, anything else keeps it due', async () => {
  setUp({ minPayment: '' });
  await pay();
  expect(alert.mock.calls[0][0]).toBe('Is this debt fully paid now?');
  expect(unpaid()).toHaveLength(1); // the payment is saved already, and it stays due
  const yes = alert.mock.calls[0][2].find((b: any) => b.text === 'Yes, fully paid');
  await act(async () => { yes.onPress(); });
  expect(unpaid()).toHaveLength(0);
  expect(mockSaved.debts[0].cycles[0].amountPaid).toBe(5000);
});

test('a debt that came back after being paid: the button finishes it, and it can be brought back', async () => {
  setUp();
  mockModel.debts = [markPaid(mockModel.debts[0], CASH, undefined, 5000)];
  const s = draw();
  await act(async () => { fireEvent.press(s.getByTestId('debt-finish')); });
  await act(async () => { alert.mock.calls[0][2].find((b: any) => b.text === 'Yes, fully paid').onPress(); });
  expect(unpaid()).toHaveLength(0);
  s.unmount();
  const again = draw();
  expect(again.getByText(/^Fully paid off/)).toBeTruthy();
  await act(async () => { fireEvent.press(again.getByTestId('debt-reopen')); });
  expect(unpaid()).toHaveLength(1);
});

test('Debts list: a finished debt sits under Paid off, and nowhere as due', async () => {
  setUp();
  mockModel.debts = [finishDebt(markPaid(mockModel.debts[0], CASH, undefined, 5000))];
  const Screen = require('../src/screens/DebtsScreen').default;
  const s = render(<ThemeProvider><Screen /></ThemeProvider>);
  await act(async () => {});
  expect(s.getByText('Paid off')).toBeTruthy();
  expect(s.getAllByText('BillEase')).toHaveLength(1);
  expect(s.queryByTestId('debt-row-d1')).toBeNull();
});

test('editing the name of a finished debt never makes it due again', async () => {
  setUp();
  mockModel.debts = [finishDebt(markPaid(mockModel.debts[0], CASH, undefined, 5000))];
  const Screen = require('../src/screens/DebtsScreen').default;
  const s = render(<ThemeProvider><Screen formOnly openDebtId="d1" onFormClosed={() => {}} /></ThemeProvider>);
  await act(async () => {});
  await act(async () => { fireEvent.changeText(s.getByDisplayValue('BillEase'), 'BillEase 2'); });
  await act(async () => { fireEvent.press(s.getByText('Save')); });
  expect(mockSaved.debts[0].creditorOrPerson).toBe('BillEase 2');
  expect(unpaid()).toHaveLength(0);
  expect(mockSaved.debts[0].finished).toBeTruthy();
});
