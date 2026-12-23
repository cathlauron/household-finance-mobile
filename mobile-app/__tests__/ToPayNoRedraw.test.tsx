import React from 'react';
import { Text } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// B-130 (Cath, 2026-12-23: "the to-pay screens most... the lag and moving from one screen to the
// other"): every switch between Bills, Debts and Loans redrew every row of all three, and a page
// with sub-pages was built twice when it opened.
let mockModel: any;
let mockRows: Record<string, number> = {};
let mockGlow: string[] = [];
const mockListeners = new Set<() => void>();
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
      return { model: mockModel, getModel: () => mockModel, saveModel: async () => {}, isLinked: false, username: 'cath', isOnline: true, guest: false, refreshModel: async () => 'up_to_date' };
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
jest.mock('../src/components/PayRow', () => ({
  __esModule: true,
  default: ({ title, glow }: any) => {
    const { Text: T } = require('react-native');
    mockRows[title] = (mockRows[title] || 0) + 1;
    if (glow) mockGlow.push(title);
    return <T>{title}</T>;
  },
}));

const cycle = (id: string) => [{ id, dueDate: '2099-01-05', amountDue: 100, amountPaid: '', paidDate: '', notes: '' }];
const bill = (id: string, name: string) => ({ id, name, category: 'Other', recurringType: 'monthly', dueDate: { day: '5' }, priority: '', owner: 'shared', notes: '', cycles: cycle(`c${id}`) });
function household() {
  const m: any = defaultModel();
  m.bills = [bill('b1', 'Meralco')];
  m.debts = [{ id: 'd1', creditorOrPerson: 'Lender', category: '', recurringType: 'monthly', dueDate: { day: '5' }, notes: '', owner: 'shared', cycles: cycle('cd1') }];
  m.loans = [{ id: 'l1', name: 'Car', loanType: '', totalAmount: 1000, expectedPayment: 100, owner: 'shared', direction: 'borrowed', recurringType: 'monthly', dueDate: { day: '5' }, actualPayments: [] }];
  return m;
}

test('switching between Bills, Debts and Loans redraws no rows; a new bill still lights up', async () => {
  mockModel = household();
  const ToPay = require('../src/screens/ToPayScreen').default;
  render(<ThemeProvider><ToPay /></ThemeProvider>);
  // The neighbouring pages are built once it has settled.
  await act(async () => { await new Promise((r) => setTimeout(r, 1700)); });
  expect(Object.keys(mockRows).sort()).toEqual(['Car', 'Lender', 'Meralco']);
  const before = { ...mockRows };
  for (const tab of ['debts', 'loans', 'bills']) {
    fireEvent.press(screen.getByTestId(`topay-tab-${tab}`));
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  }
  expect(mockRows).toEqual(before);
  // Something really added: drawn, and it glows.
  mockModel = { ...mockModel, bills: [...mockModel.bills, bill('b2', 'Netflix')] };
  await act(async () => { mockListeners.forEach((l) => l()); });
  expect(mockRows.Netflix).toBeGreaterThan(0);
  expect(mockGlow).toEqual(expect.arrayContaining(['Netflix']));
  expect(mockGlow).not.toContain('Meralco');
});

test('a page with sub-pages is built once, not again when its width is known', async () => {
  const SlidingPages = require('../src/components/SlidingPages').default;
  let built = 0;
  function Page() {
    React.useEffect(() => { built += 1; }, []);
    return <Text>page</Text>;
  }
  for (const inline of [false, true]) {
    built = 0;
    const r = render(<ThemeProvider><SlidingPages testID="pages" inline={inline} options={[{ id: 'a', label: 'A' }]} value="a" onChange={() => {}} renderPage={() => <Page />} /></ThemeProvider>);
    await act(async () => {});
    const size = (width: number) => fireEvent(r.getByTestId('pages-viewport'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: 700 } } });
    size(390);
    size(0); // covered by another page
    size(390);
    expect(built).toBe(1);
    r.unmount();
  }
});

// The lists are redrawn less often now, so the date has to move them on by itself: left open
// overnight, "due today" and "overdue" must be the new day's.
test('a new day redraws the lists when the app comes back', async () => {
  const { AppState } = require('react-native');
  const back: ((s: string) => void)[] = [];
  const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, fn: any) => {
    back.push(fn);
    return { remove: () => {} };
  }) as any);
  mockModel = household();
  mockRows = {};
  const ToPay = require('../src/screens/ToPayScreen').default;
  render(<ThemeProvider><ToPay /></ThemeProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 1700)); });
  const before = { ...mockRows };
  await act(async () => { back.forEach((fn) => fn('active')); });
  expect(mockRows).toEqual(before); // same day: nothing to redraw
  const RealDate = Date;
  const later = RealDate.now() + 86400000;
  const now = jest.spyOn(Date, 'now').mockImplementation(() => later);
  (global as any).Date = class extends RealDate {
    constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(later); }
  };
  try {
    await act(async () => { back.forEach((fn) => fn('active')); });
  } finally {
    (global as any).Date = RealDate;
    now.mockRestore();
    spy.mockRestore();
  }
  for (const row of ['Meralco', 'Lender', 'Car']) expect(mockRows[row]).toBeGreaterThan(before[row]);
});
