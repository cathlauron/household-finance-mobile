import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// B-138 (Cath, 2026-12-24): a bill with a missed month opens on that month, and Pay clears it.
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


test('B-138: a bill with two unpaid months pays the older one', async () => {
  const m: any = defaultModel();
  m.balanceAccounts = { ...m.balanceAccounts, cash: [{ id: 'c1', name: 'Cash', amount: 20000 }] };
  const old = monthsAgo(2);
  const round = (id: string, dueDate: string) => ({ id, dueDate, amountDue: 2300, amountPaid: '', paidDate: '', notes: '', paymentMethod: { type: 'cash', accountId: 'c1' } });
  m.bills = [{ id: 'b1', name: 'House', category: '', recurringType: 'monthly', dueDate: { day: '16' }, notes: '', owner: 'shared', cycles: [round('old', old), round('new', monthsAgo(-1))] }];
  mockModel = m;
  mockParams = { kind: 'bill', id: 'b1' };
  const s = draw();
  await act(async () => {});
  expect(s.getByText(`Overdue · was due ${short(old)}`)).toBeTruthy();
  await act(async () => { fireEvent.press(s.getByTestId('pay-detail-mark-paid')); });
  await act(async () => { fireEvent.press(s.getByTestId('pay-from-confirm')); });
  const cycles = mockSaved.bills[0].cycles;
  expect(cycles).toHaveLength(2);
  expect(cycles[0].amountPaid).toBe(2300);
  expect(cycles[1].amountPaid).toBe('');
});
