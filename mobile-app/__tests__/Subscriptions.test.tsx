import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// B-142 to B-146 (Cath, 2026-12-24: "check the logic behind the subscriptions"): what the
// screens show. The maths itself is in tests/subscriptions.test.mjs.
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

// Built from today, so the checks mean the same on any day.
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const short = (s: string) => { const d = new Date(s + 'T00:00:00'); return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]} ${d.getDate()}`; };
let n = 0;
const round = (dueDate: string, amountDue: number, more: any = {}) => ({ id: `r${++n}`, dueDate, amountDue, amountPaid: '', paidDate: '', notes: '', ...more });
const paid = (dueDate: string, amt: number) => round(dueDate, amt, { amountPaid: amt, paidDate: inDays(-70) });
const bill = (id: string, name: string, on: string, cycles: any[], more: any = {}) => ({ id, name, category: '', recurringType: 'monthly', dueDate: { day: String(Number(on.slice(8))) }, priority: '', notes: '', owner: 'shared', isSubscription: true, subscriptionStatus: 'active', cycles, ...more });
const SOON = inDays(6);
const yearly = () => bill('y', 'Canva', SOON, [round(SOON, 1200)], { recurringType: 'annual', dueDate: { month: Number(SOON.slice(5, 7)), day: String(Number(SOON.slice(8))) } });
const monthly = () => bill('m', 'Netflix', SOON, [round(SOON, 549)]);
const gone = (cycles = [round(SOON, 299)]) => bill('g', 'Spotify', SOON, cycles, { subscriptionStatus: 'cancelled', cancelledOn: inDays(-1) });

async function draw(file: string, bills: any[], params: any = {}) {
  mockModel = { ...defaultModel(), bills };
  mockSaved = null;
  mockParams = params;
  const Screen = file === 'Bills' ? require('../src/screens/BillsScreen').default
    : file === 'Pay' ? require('../src/screens/PayDetailScreen').default
    : file === 'Audit' ? require('../src/screens/reports/SubscriptionAuditReport').default
    : require('../src/screens/SubscriptionsScreen').default;
  const s = render(<ThemeProvider><Screen /></ThemeProvider>);
  await act(async () => {});
  return s;
}
const text = (s: any) => { const out: string[] = []; const walk = (x: any) => { if (typeof x === 'string') out.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x) walk(x.children); }; walk(s.toJSON()); return out.join(''); };
let alert: jest.SpyInstance;
beforeEach(() => { alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {}); });
afterEach(() => alert.mockRestore());

test('B-143: To-Pay, the Subscriptions page and the Audit give the same cost a month', async () => {
  const all = [yearly(), monthly(), gone()];
  expect(text(await draw('Bills', all))).toContain('2 active · ₱649 a month');
  const page = text(await draw('Subs', all));
  expect(page).toContain('₱649 a month');
  expect(page).toContain('₱7,788 a year on 2 subscriptions');
  expect(page).toContain('Yearly');
  const audit = text(await draw('Audit', all));
  expect(audit).toContain('₱649.00');
  expect(audit).not.toContain('Spotify');
});

test('B-142: a cancelled subscription leaves the To-Pay list and its page asks for nothing', async () => {
  const s = await draw('Bills', [monthly(), gone()]);
  expect(s.queryByTestId('bill-row-m')).toBeTruthy();
  expect(s.queryByTestId('bill-row-g')).toBeNull();
  const page = await draw('Pay', [gone()], { kind: 'bill', id: 'g' });
  expect(page.queryByTestId('pay-detail-mark-paid')).toBeNull();
  expect(text(page)).toContain(`Cancelled ${short(inDays(-1))}`);
  expect(text(page)).not.toContain(`in 6 days`);
});

// Cath, 2026-12-24: "it should show as cancelled where i could renew anytime if i want to".
test('B-142: a month past due is not owed after cancelling, and its page can renew it', async () => {
  const late = () => gone([round(inDays(-20), 299), round(SOON, 299)]);
  const s = await draw('Bills', [late()]);
  expect(s.queryByTestId('bill-row-g')).toBeNull();
  expect(text(s)).toContain('Still to pay this month₱0.00');
  const page = await draw('Pay', [late()], { kind: 'bill', id: 'g' });
  expect(page.queryByTestId('pay-detail-mark-paid')).toBeNull();
  await act(async () => { fireEvent.press(page.getByTestId('subscription-renew')); });
  expect(mockSaved.bills[0].subscriptionStatus).toBe('active');
  expect(mockSaved.bills[0].cycles.map((c: any) => c.dueDate)).toEqual([SOON]);
  expect((await draw('Pay', [monthly()], { kind: 'bill', id: 'm' })).queryByTestId('subscription-renew')).toBeNull();
});

test('B-142: Renew is due next time, not for the months it was stopped', async () => {
  const s = await draw('Subs', [bill('g', 'Spotify', SOON, [round(inDays(-40), 299)], { subscriptionStatus: 'cancelled', cancelledOn: inDays(-60) })]);
  await act(async () => { fireEvent.press(s.getByText('Renew')); });
  expect(mockSaved.bills[0].subscriptionStatus).toBe('active');
  expect(mockSaved.bills[0].cycles.map((c: any) => c.dueDate)).toEqual([SOON]);
});

// Cath, 2026-12-24: "past due subscriptions are cancelled subscriptions".
test('B-147: past due: under Cancelled, not on To-Pay; its page can renew it or log a payment', async () => {
  const late = () => bill('m', 'Netflix', SOON, [round(inDays(-20), 549)]);
  expect((await draw('Bills', [late()])).queryByTestId('bill-row-m')).toBeNull();
  const subs = await draw('Subs', [late()]);
  expect(subs.getByText('Renew')).toBeTruthy();
  expect(text(subs)).toContain(`Not paid on ${short(inDays(-20))}`);
  const page = await draw('Pay', [late()], { kind: 'bill', id: 'm' });
  expect(text(page)).toContain(`Cancelled · not paid on ${short(inDays(-20))}`);
  expect(page.queryByTestId('pay-detail-mark-paid')).toBeNull();
  await act(async () => { fireEvent.press(page.getByTestId('subscription-paid')); });
  await act(async () => { fireEvent.press(page.getByTestId('pay-mode-record')); });
  await act(async () => { fireEvent.press(page.getByTestId('pay-from-confirm')); });
  expect(mockSaved.bills[0].cycles.map((c: any) => [c.dueDate, c.amountPaid])).toEqual([[inDays(-20), 549], [expect.any(String), '']]);
  // Cancelled by hand with nothing past due: there is no payment to log.
  expect((await draw('Pay', [gone()], { kind: 'bill', id: 'g' })).queryByTestId('subscription-paid')).toBeNull();
});

test('B-144: "cancel by" is the day before the next renewal', async () => {
  const s = await draw('Subs', [monthly()]);
  await act(async () => { fireEvent(s.getByText('Netflix'), 'longPress'); });
  expect(alert.mock.calls[0][2].map((b: any) => b.text)).toContain(`Remind me to cancel by ${short(inDays(5))}`);
});

test('B-144: a "cancel by" day that has passed no longer needs a look', async () => {
  expect(text(await draw('Subs', [{ ...monthly(), cancelBy: inDays(-2) }]))).not.toContain('Needs a look');
  expect(text(await draw('Subs', [{ ...monthly(), cancelBy: inDays(5) }]))).toContain(`Cancel by ${short(inDays(5))}`);
});

test('B-143: Price up shows the price before, never a carried amount', async () => {
  const up = text(await draw('Subs', [bill('m', 'Netflix', SOON, [paid(inDays(-25), 549), round(SOON, 619)])]));
  expect(up).toContain('Price up');
  expect(up).toContain('Was ₱549');
  const carried = text(await draw('Subs', [bill('m', 'Netflix', SOON, [{ ...paid(inDays(-25), 300), dueBefore: 549 }, round(SOON, 798, { carriedIn: 249 })])]));
  expect(carried).not.toContain('Price up');
  expect(carried).toContain('₱549 a month');
});

test('B-146: "Still to pay this month" counts every unpaid month, not only the oldest', async () => {
  const b = bill('b', 'House', SOON, [round(inDays(-35), 2300), round(inDays(0), 2300)], { isSubscription: false });
  expect(text(await draw('Bills', [b]))).toContain('₱4,600.00');
  // B-149 (Cath's rule since): both of them past, so this month's own is owed as well.
  const c = bill('b', 'House', SOON, [round(inDays(-70), 2300), round(inDays(-35), 2300)], { isSubscription: false });
  expect(text(await draw('Bills', [c]))).toMatch(/₱(6,900|9,200)\.00/);
});
