// App health reports (Cath's yes, 2026-12-23): the app notes when it was slow, froze, showed an
// error or closed by itself, so Claude can find and fix it without Cath describing it.
// This file is the plain logic (no phone parts), checked by tests/healthLog.test.mjs.
//
// Never kept: amounts, names, notes, typed text, ids. Only which screen, which button (its fixed
// code name), how long, how often and the kind of error.

export type HealthKind = 'slowTap' | 'freeze' | 'error' | 'closed';
export type HealthRow = {
  kind: HealthKind;
  screen: string;
  tap: string; // the button's code name, '' when nothing was tapped just before
  detail: string; // error text (cleaned), or why the app closed
  app: string; // app version
  times: number;
  worstMs: number;
  totalMs: number;
  first: number; // when, in ms
  last: number;
};
export type HealthEvent = { kind: HealthKind; screen?: string; tap?: string; detail?: string; app: string; ms?: number; at: number };

export const SLOW_TAP_MS = 300; // a tap that keeps the app busy longer than this feels slow
export const FREEZE_MS = 400; // the app did nothing at all for this long
export const MAX_ROWS = 60;
export const KEEP_MS = 14 * 24 * 3600_000;
export const SHARED_ROWS = 40;

// Buttons whose code name ends in something from the household (an id, a username, a label):
// only the fixed start is kept. tests/healthLog.test.mjs fails when a new one is missing here.
export const CUT_AFTER = [
  'account-currency-', 'account-row-', 'account-swipe-', 'account-switcher-item-', 'accounts-add-', 'account-card-', 'bill-row-', 'bill-swipe-',
  'bills-plan-', 'calendar-add-', 'calendar-band-', 'choice-', 'currency-', 'debt-paid-row-', 'debt-row-', 'debt-swipe-',
  'delete-successor-', 'event-swipe-', 'goal-row-', 'goal-swipe-', 'grocery-paid-', 'grocery-swipe-', 'help-a-', 'help-q-',
  'history-row-', 'home-wallet-card-', 'income-row-', 'income-swipe-', 'insights-', 'investment-pick-', 'investment-row-',
  'link-choice-', 'loan-form-payment-', 'loan-payment-remove-', 'loan-payment-row-', 'loan-row-', 'loan-swipe-', 'lts-bar-',
  'lts-item-', 'lts-line-', 'place-payment-', 'premium-billing-', 'theme-menu-', 'trail-', 'transfer-row-', 'transfer-from-',
  'transfer-to-', 'travel-item-paid-', 'travel-item-', 'travel-page-todo-edit-', 'trip-swipe-', 'txn-installments-', 'txn-kind-',
  'txn-row-', 'txn-swipe-', 'widget-add-', 'topay-tab-', 'all-row-', 'all-paid-', 'all-section-', 'all-swipe-', 'pay-now-', 'not-owed-', 'put-back-',
];
// Fixed words on buttons without a code name. Anything else is "a button": its words could be
// a person's or a bill's name.
const PLAIN_WORDS = ['Add', 'Save', 'Cancel', 'Done', 'Back', 'Close', 'Delete', 'Edit', 'Search', 'Continue', 'Skip', 'Notifications', 'Next month', 'Previous month', 'Add on this day', 'Open Accounts'];

export function safeTapName(testID?: unknown, label?: unknown): string {
  if (typeof testID === 'string' && testID) {
    const cut = CUT_AFTER.filter((p) => testID.startsWith(p)).sort((a, b) => b.length - a.length)[0];
    if (cut) return cut.slice(0, -1);
    if (/^[a-z][a-z0-9-]*$/.test(testID)) return testID.replace(/\d+/g, '#').slice(0, 40);
  }
  if (typeof label === 'string' && PLAIN_WORDS.includes(label)) return label;
  return 'a button';
}

// Screen names are fixed words in the app's code (letters only).
export const safeScreen = (s: unknown): string => (typeof s === 'string' && /^[A-Za-z][A-Za-z -]{0,39}$/.test(s) ? s : 'unknown');

// An error's own words, without anything in quotes, numbers, emails or web addresses.
export function safeErrorText(name: unknown, message: unknown): string {
  const n = typeof name === 'string' && /^[A-Za-z]{1,40}$/.test(name) ? name : 'Error';
  // Only well-known kinds of messages are kept; any other could repeat what someone typed.
  const m = typeof message === 'string' ? message : '';
  const known = /(is not a function|undefined|null|is not iterable|Rendered (more|fewer) hooks|Maximum (call stack|update depth)|Invalid hook call|Timed out|Network request failed|permission|Out of memory|Text strings must be rendered|Objects are not valid)/i.exec(m);
  if (!known) return n;
  const clean = m
    .split('\n')[0]
    .replace(/(["'`“‘]).*?["'`”’]/g, '"…"')
    .replace(/https?:\/\/\S+/g, '[url]')
    .replace(/\S+@\S+/g, '[email]')
    .replace(/\d[\d,.]*/g, '#');
  // The part around the known words: a few words before, a few after.
  const at = Math.max(0, clean.search(new RegExp(known[1].replace(/[()]/g, '\\$&'), 'i')) - 60);
  return `${n}: ${clean.slice(at, at + 140)}`;
}

// The first few places in the code an error came from: function names and positions only.
export function safeStack(stack: unknown): string {
  if (typeof stack !== 'string') return '';
  return stack
    .split('\n')
    .map((l) => /^\s*(?:at\s+)?([\w$.<>]+)?\s*[(@].*?:(\d+):(\d+)\)?\s*$/.exec(l))
    .filter((m): m is RegExpExecArray => !!m)
    .slice(0, 4)
    .map((m) => `${m[1] || '?'}@${m[2]}:${m[3]}`)
    .join(' < ');
}

const sameRow = (r: HealthRow, e: HealthRow) => r.kind === e.kind && r.screen === e.screen && r.tap === e.tap && r.detail === e.detail && r.app === e.app;

// The same thing happening again adds to its row, so the list stays short.
export function addEvent(rows: HealthRow[], e: HealthEvent): HealthRow[] {
  const ms = Math.max(0, Math.round(e.ms ?? 0));
  const row: HealthRow = { kind: e.kind, screen: safeScreen(e.screen), tap: e.tap ?? '', detail: e.detail ?? '', app: e.app, times: 1, worstMs: ms, totalMs: ms, first: e.at, last: e.at };
  const fresh = rows.filter((r) => e.at - r.last <= KEEP_MS);
  const i = fresh.findIndex((r) => sameRow(r, row));
  if (i >= 0) {
    const r = fresh[i];
    fresh[i] = { ...r, times: r.times + 1, worstMs: Math.max(r.worstMs, ms), totalMs: r.totalMs + ms, last: e.at };
    return fresh;
  }
  return trim([...fresh, row]);
}

const weight = (r: HealthRow) => (r.kind === 'closed' ? 3e9 : r.kind === 'error' ? 2e9 : 0) + r.totalMs;
function trim(rows: HealthRow[]): HealthRow[] {
  if (rows.length <= MAX_ROWS) return rows;
  const drop = rows.reduce((a, b) => (weight(b) < weight(a) ? b : a));
  return rows.filter((r) => r !== drop);
}

// What was saved on the phone, or nothing when it can't be read.
export function readRows(text: string | null): HealthRow[] {
  try {
    const v = JSON.parse(text || '[]');
    return Array.isArray(v) ? v.filter((r) => r && typeof r.kind === 'string' && typeof r.times === 'number' && typeof r.last === 'number') : [];
  } catch {
    return [];
  }
}

export type HealthReport = { app: string; rows: { kind: HealthKind; screen: string; tap: string; detail: string; app: string; times: number; worstMs: number; averageMs: number; first: string; last: string }[] };

// What Claude reads: worst first (closed by itself, errors, then the most time lost).
export function healthReport(rows: HealthRow[], app: string, now: number): HealthReport {
  return {
    app,
    rows: rows
      .filter((r) => now - r.last <= KEEP_MS)
      .sort((a, b) => weight(b) - weight(a))
      .slice(0, SHARED_ROWS)
      .map((r) => ({ kind: r.kind, screen: r.screen, tap: r.tap, detail: r.detail, app: r.app, times: r.times, worstMs: r.worstMs, averageMs: Math.round(r.totalMs / r.times), first: new Date(r.first).toISOString(), last: new Date(r.last).toISOString() })),
  };
}

// Why the phone says the app closed (Android 11 and newer). Only the bad ones are reported.
export type PhoneExit = { reason: number; at: number; trace?: string };
const BAD: Record<number, string> = { 3: 'phone ran out of memory', 4: 'crash', 5: 'native crash', 6: 'not responding', 9: 'used too much power or memory' };
export function closedReasons(exits: PhoneExit[] | null, openMark: { at: number } | null, seenUntil: number): { at: number; detail: string }[] {
  if (exits) {
    return exits
      .filter((x) => x.at > seenUntil && BAD[x.reason])
      // Out of memory in the background is normal for a phone: only counts while it was in use.
      .filter((x) => x.reason !== 3 || (!!openMark && x.at >= openMark.at))
      .map((x) => ({ at: x.at, detail: x.trace ? `${BAD[x.reason]}: ${x.trace.replace(/[^\w$.<>() ]/g, ' ').slice(0, 400)}` : BAD[x.reason] }));
  }
  // An older phone can't say why; only that the app was on screen and never left it properly.
  return openMark ? [{ at: openMark.at, detail: 'closed while in use, reason unknown' }] : [];
}
