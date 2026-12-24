import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// Cath, 2026-12-24 (picked "One list, urgent first", mockup to-pay-cleaner B): To-Pay opens on
// everything together, with one total, and Pay on each row pays it without opening its page.
let mockModel: any;
const mockListeners = new Set<() => void>();
const mockSaved: any[] = [];
const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/authFirebase', () => ({ getCurrentFirebaseUser: () => null }));
jest.mock('../src/DataContext', () => {
  const R = require('react');
  return {
    QuietWhenHidden: ({ children }: any) => children,
    useData: () => {
      const [, again] = R.useState(0);
      R.useEffect(() => {
        const l = () => again((n: number) => n + 1);
        mockListeners.add(l);
        return () => { mockListeners.delete(l); };
      }, []);
      return {
        model: mockModel, getModel: () => mockModel, isLinked: false, username: 'cath', isOnline: true, guest: false, refreshModel: async () => 'up_to_date',
        saveModel: async (m: any) => { mockModel = m; mockSaved.push(m); mockListeners.forEach((l) => l()); },
      };
    },
    withTimeout: (p: any) => p,
  };
});
const mockNav = { navigate: jest.fn(), setOptions: jest.fn(), addListener: () => () => {}, goBack: jest.fn(), push: jest.fn(), getState: () => ({ routes: [] }) };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ name: 'To-Pay', params: {} }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

const t = new Date();
const iso = (n: number) => {
  const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const pm = { type: 'cash', accountId: 'cash1' };
const cyc = (id: string, due: string, amt: number) => ({ id, dueDate: due, amountDue: amt, amountPaid: '', paidDate: '', notes: '', paymentMethod: pm });
function household() {
  const m: any = defaultModel();
  m.balanceAccounts = { ...m.balanceAccounts, cash: [{ id: 'cash1', name: 'Wallet', amount: 50000 }] };
  const base = { category: 'Other', notes: '', owner: 'shared', recurringType: 'onetime', dueDate: {}, priority: '' };
  m.bills = [{ ...base, id: 'water', name: 'Water', cycles: [cyc('w1', iso(0), 640)] }];
  m.debts = [{ ...base, id: 'lender', creditorOrPerson: 'Lender', minPayment: 1500, recurringType: 'monthly', dueDate: { day: '5' }, cycles: [cyc('d1', iso(-4), 9000)] }];
  m.loans = [
    { id: 'car', name: 'Motorcycle', loanType: '', totalAmount: 4200, expectedPayment: 4200, owner: 'shared', direction: 'borrowed', recurringType: 'onetime', dueDate: { date: iso(0) }, actualPayments: [{ id: 'x', date: iso(-400), expected: 4200, actual: 0, paymentMethod: pm }] },
    { id: 'lent', name: 'Friend', loanType: '', totalAmount: 500, expectedPayment: 500, owner: 'shared', direction: 'lent', recurringType: 'onetime', dueDate: { date: iso(0) }, actualPayments: [] },
  ];
  m.travel = [{ id: 'trip', name: 'BKK', checklist: [{ id: 'hotel', title: 'Hotel', cost: 2000, dueDate: iso(0), checked: false }] }];
  return m;
}
const all = () => within(screen.getByTestId('topay-pages-page-all'));
async function open() {
  mockModel = household();
  mockSaved.length = 0;
  mockNav.navigate.mockClear();
  const ToPay = require('../src/screens/ToPayScreen').default;
  render(<ThemeProvider><ToPay /></ThemeProvider>);
  await act(async () => {});
}
const press = async (id: string) => { await act(async () => { fireEvent.press(screen.getByTestId(id)); }); };

test('it opens on one list: every kind, past due first, one total, no money lent', async () => {
  await open();
  expect(all().getByText('₱8,340.00')).toBeTruthy(); // 1,500 + 640 + 4,200 + 2,000
  expect(all().getByTestId('all-words').props.children).toBe('₱0 paid · 4 left');
  expect(within(screen.getByTestId('all-section-late')).getByText('Lender')).toBeTruthy();
  expect(all().getByText('of ₱9,000')).toBeTruthy();
  const week = within(screen.getByTestId('all-section-week'));
  for (const name of ['Water', 'Motorcycle', 'Hotel']) expect(week.getByText(name)).toBeTruthy();
  expect(week.getByText('Due today · Bill')).toBeTruthy();
  expect(all().queryByText('Friend')).toBeNull();
  // Tapping the row still opens its page; a trip item opens its trip.
  await press('all-row-water');
  expect(mockNav.navigate).toHaveBeenLastCalledWith('PayDetail', { kind: 'bill', id: 'water' });
  await press('all-row-hotel');
  expect(mockNav.navigate).toHaveBeenLastCalledWith('Travel', { tripId: 'trip', backTitle: 'To-Pay' });
});

test('Pay on a row pays that one, and it moves to Paid this month', async () => {
  await open();
  await press('pay-now-water');
  expect(screen.getByText('Pay Water')).toBeTruthy();
  expect(mockSaved).toHaveLength(0); // nothing is paid until it's confirmed
  await press('pay-from-confirm');
  expect(mockSaved).toHaveLength(1);
  expect(mockModel.bills[0].cycles[0]).toMatchObject({ amountPaid: 640, paidDate: iso(0), paymentMethod: pm });
  expect(mockModel.debts).toEqual(household().debts); // nothing else changed
  expect(within(screen.getByTestId('all-section-paid')).getByText('Water')).toBeTruthy();
  expect(all().getByTestId('all-words').props.children).toBe('₱640 paid · 3 left');
  expect(mockNav.navigate).not.toHaveBeenCalled();
});

test('Pay on a debt asks for its minimum, and on a loan for its payment', async () => {
  await open();
  await press('pay-now-lender');
  expect(screen.getByText('Pay Lender')).toBeTruthy();
  await press('pay-from-confirm');
  expect(mockModel.debts[0].cycles.find((c: any) => c.id === 'd1').amountPaid).toBe(1500);
  await press('pay-now-car');
  expect(screen.getByText('Pay Motorcycle')).toBeTruthy();
  await press('pay-from-confirm');
  expect(mockModel.loans[0].actualPayments.slice(-1)[0]).toMatchObject({ actual: 4200, date: iso(0) });
  expect(within(screen.getByTestId('all-section-paid')).getByText(/^Fully paid off/)).toBeTruthy();
});

test('a payment made on the other phone meanwhile is kept', async () => {
  await open();
  await press('pay-now-water');
  // Not on screen yet: the newest data already has another payment.
  mockModel = { ...mockModel, loans: [{ ...mockModel.loans[0], actualPayments: [{ id: 'other', date: iso(0), expected: 4200, actual: 100 }] }, mockModel.loans[1]] };
  await press('pay-from-confirm');
  expect(mockModel.loans[0].actualPayments.map((p: any) => p.id)).toEqual(['other']);
  expect(mockModel.bills[0].cycles[0].amountPaid).toBe(640);
});

test('+ on All opens the bill form (it switches to a debt or a loan there)', async () => {
  await open();
  const { requestToPayAdd, onToPaySwitchAdd } = require('../src/fabActions');
  const asked: any[] = [];
  const off = onToPaySwitchAdd((sub: string, carry: any) => asked.push([sub, carry.date]));
  requestToPayAdd('2026-12-30');
  off();
  expect(asked).toEqual([['bills', '2026-12-30']]);
});
