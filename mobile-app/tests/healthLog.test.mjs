// App health reports (Cath's yes, 2026-12-23): slow taps, freezes, errors and the app closing by
// itself, without amounts, names or ids.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addEvent, closedReasons, CUT_AFTER, healthReport, KEEP_MS, MAX_ROWS, readRows, safeErrorText, safeScreen, safeStack, safeTapName, SHARED_ROWS } from '../src/health/healthLog.ts';

const at = Date.UTC(2026, 11, 23);
const ev = (o = {}) => ({ kind: 'slowTap', screen: 'Home', tap: 'home-add', ms: 500, app: '3.12.0', at, ...o });

test('the same slow tap again adds to its row: times, worst and average', () => {
  let rows = addEvent([], ev());
  rows = addEvent(rows, ev({ ms: 900, at: at + 1000 }));
  assert.equal(rows.length, 1);
  const r = healthReport(rows, '3.12.0', at + 2000).rows[0];
  assert.deepEqual([r.times, r.worstMs, r.averageMs], [2, 900, 700]);
  assert.equal(addEvent(rows, ev({ screen: 'Bills' })).length, 2);
});

test('worst comes first: closed by itself, errors, then the most time lost', () => {
  let rows = addEvent([], ev({ ms: 9000 }));
  rows = addEvent(rows, ev({ kind: 'error', detail: 'TypeError', ms: 0 }));
  rows = addEvent(rows, ev({ kind: 'closed', detail: 'crash', ms: 0 }));
  rows = addEvent(rows, ev({ tap: 'x', ms: 400 }));
  assert.deepEqual(healthReport(rows, 'a', at).rows.map((r) => r.kind), ['closed', 'error', 'slowTap', 'slowTap']);
});

test('the list stays short, drops old rows, and never drops a crash for a slow tap', () => {
  let rows = addEvent([], ev({ kind: 'closed', detail: 'crash', ms: 0 }));
  for (let i = 0; i < 200; i++) rows = addEvent(rows, ev({ tap: `t${i}`, ms: 300 + i }));
  assert.ok(rows.length <= MAX_ROWS);
  assert.ok(rows.some((r) => r.kind === 'closed'));
  assert.equal(healthReport(rows, 'a', at).rows.length, SHARED_ROWS);
  assert.equal(addEvent(rows, ev({ at: at + KEEP_MS + 1 })).length, 1);
  assert.equal(healthReport(rows, 'a', at + KEEP_MS + 1).rows.length, 0);
});

test('button names never carry a username, an id or a label', () => {
  assert.equal(safeTapName('account-switcher-item-cath'), 'account-switcher-item');
  assert.equal(safeTapName('bill-row-bill_8f3a'), 'bill-row');
  assert.equal(safeTapName('travel-item-paid-abc'), 'travel-item-paid');
  assert.equal(safeTapName('txn-save'), 'txn-save');
  assert.equal(safeTapName('Mama Cath'), 'a button');
  assert.equal(safeTapName(undefined, 'Miduri, ₱7,000'), 'a button');
  assert.equal(safeTapName(undefined, 'Save'), 'Save');
  assert.equal(safeScreen('/bill/123'), 'unknown');
});

// Every button name in the app that ends in household data must be cut (this fails when a new
// one is added without a line in CUT_AFTER).
test('every changing button name in the app is cut', () => {
  const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');
  const files = fs.readdirSync(src, { recursive: true }).filter((f) => /\.tsx$/.test(f));
  const missing = new Set();
  let seen = 0;
  for (const f of files) {
    const text = fs.readFileSync(path.join(src, f), 'utf8');
    for (const m of text.matchAll(/testID(?:=\{|:\s*)(?:[^`}\n]*?)`([^`$]*)\$\{/g)) {
      if (!m[1]) continue; // `${testID}-add`: starts with a name checked where it is given
      seen++;
      const names = m[1] === 'transfer-' ? ['transfer-from-', 'transfer-to-'] : [m[1]];
      names.forEach((n) => { if (!CUT_AFTER.some((c) => n.startsWith(c))) missing.add(`${f}: ${m[1]}`); });
    }
  }
  assert.ok(seen > 40, `only ${seen} found: the search is broken`);
  assert.deepEqual([...missing], []);
});

test('error text keeps what broke, never what someone typed', () => {
  assert.equal(safeErrorText('TypeError', "Cannot read property 'amount' of undefined"), 'TypeError: Cannot read property "…" of undefined');
  assert.equal(safeErrorText('Error', 'Could not save Mama Cath 7000'), 'Error');
  assert.ok(!/7000|jo@x/.test(safeErrorText('Error', 'Timed out for jo@x.com 7000')));
  assert.equal(safeStack('TypeError: x\n    at saveBill (address at index.android.bundle:1:23456)\n    at anonymous (address at index.android.bundle:1:99)'), 'saveBill@1:23456 < anonymous@1:99');
});

test('closed by itself: only bad reasons, only new ones, memory only while in use', () => {
  const exits = [{ reason: 4, at: 100 }, { reason: 10, at: 200 }, { reason: 6, at: 300, trace: 'a.b.C.run' }, { reason: 3, at: 400 }];
  assert.deepEqual(closedReasons(exits, null, 150), [{ at: 300, detail: 'not responding: a.b.C.run' }]);
  assert.equal(closedReasons(exits, { at: 350 }, 350)[0].detail, 'phone ran out of memory');
  assert.equal(closedReasons(null, { at: 5 }, 0).length, 1);
  assert.deepEqual(closedReasons(null, null, 0), []);
});

test('a broken saved list starts again instead of breaking the app', () => {
  assert.deepEqual(readRows('{oops'), []);
  assert.deepEqual(readRows('[1,null]'), []);
});
