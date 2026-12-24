// B-144 (Cath, 2026-12-24: "check the logic behind the subscriptions"): reminders are about the
// next unpaid date and its own amount, and an old "cancel by" day doesn't silence them.
const mockScheduled: any[] = [];
const mockCategories: any[] = [];
jest.mock('expo-notifications', () => new Proxy(
  {
    __esModule: true,
    setNotificationHandler: () => {},
    cancelAllScheduledNotificationsAsync: async () => { mockScheduled.length = 0; },
    getPermissionsAsync: async () => ({ status: 'granted' }),
    setNotificationChannelAsync: async () => {},
    setNotificationCategoryAsync: async (id: string, actions: any[]) => { mockCategories.push({ id, actions }); },
    scheduleNotificationAsync: async (r: any) => { mockScheduled.push(r); return 'x'; },
    SchedulableTriggerInputTypes: { DATE: 'date', TIME_INTERVAL: 'timeInterval' },
    AndroidImportance: { DEFAULT: 3 },
  } as any,
  { get: (t, k) => (k in t ? t[k] : k === '__esModule' ? false : () => undefined) }
));

const { defaultModel } = require('../src/defaultModel');
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function model(extra: any = {}) {
  const m: any = defaultModel();
  m.settings = { ...m.settings, pushNotificationsEnabled: true, weeklyRecapEnabled: false, paydayNudgeEnabled: false, envelopeAlertsEnabled: false, closeOutReminderEnabled: false, ...extra };
  return m;
}
const round = (id: string, dueDate: string, amountDue: number, more: any = {}) => ({ id, dueDate, amountDue, amountPaid: '', paidDate: '', notes: '', ...more });
const bill = (cycles: any[], more: any = {}) => ({ id: 'b', name: 'Netflix', category: '', recurringType: 'monthly', dueDate: { day: '5' }, priority: '', notes: '', owner: 'shared', cycles, ...more });
const sub = (cycles: any[], more: any = {}) => bill(cycles, { isSubscription: true, subscriptionStatus: 'active', ...more });
const about = async (b: any) => {
  const { rescheduleBillNotifications } = require('../src/pushNotifications');
  await rescheduleBillNotifications({ ...model({ notifyDaysBefore: 3 }), bills: [b] });
  return mockScheduled.filter((r) => r.content.title.includes('Netflix')).map((r) => [iso(new Date(r.trigger.date)), r.content.title, r.content.body]);
};
beforeEach(() => { mockScheduled.length = 0; jest.useFakeTimers({ now: new Date(2026, 10, 24, 9, 0, 0) }); });
afterEach(() => jest.useRealTimers());

test('B-144: paid early: the reminder is for the next unpaid month, bill or subscription', async () => {
  const cycles = [round('1', '2026-12-05', 549, { amountPaid: 549, paidDate: '2026-11-20' }), round('2', '2027-01-05', 549)];
  expect((await about(bill(cycles))).map((r) => r[0])).toEqual(['2027-01-02']);
  expect((await about(sub(cycles))).map((r) => r[0])).toEqual(['2027-01-02']);
});
test('B-144: a "cancel by" day that has passed: the usual renewal reminder is back', async () => {
  expect(await about(sub([round('1', '2026-12-05', 549)], { cancelBy: '2026-11-04' }))).toEqual([['2026-12-02', 'Still want Netflix?', expect.stringContaining('₱549.00')]]);
});
test('B-144: the renewal amount is that month\'s own', async () => {
  const [r] = await about(sub([round('1', '2026-12-05', 619), round('2', '2027-01-05', 549)]));
  expect(r[2]).toContain('₱619.00');
});
test('B-142: a cancelled one has no reminder', async () => {
  expect(await about(sub([round('1', '2026-12-05', 549)], { subscriptionStatus: 'cancelled', cancelBy: '2026-12-04' }))).toEqual([]);
});
