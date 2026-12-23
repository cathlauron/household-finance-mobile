import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { makeHandler, scheduled } from '../src/index.js';
import { cleanShared, SETTLE_MS } from '../src/share.js';
import { checkEntry, todayIn } from '../src/mcp.js';
import { signJwt, fromFields, toFields } from '../src/firestore.js';

const SECRET = 'a'.repeat(40);
const env = { CONNECTOR_SECRET: SECRET, FINANCE_FLOW_UID: 'uid1' };

function fakeStore(docs = {}) {
  let n = 0;
  return {
    docs,
    async get(p) { return docs[p] ? { id: p.split('/').pop(), ...docs[p] } : null; },
    async list(p) { return Object.entries(docs).filter(([k]) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(([k, v]) => ({ id: k.split('/').pop(), ...v })); },
    async create(p, data) { const id = 'q' + ++n; docs[`${p}/${id}`] = data; return id; },
    async put(p, id, data) { docs[`${p}/${id}`] = data; return id; },
    async remove(p) { delete docs[p]; },
  };
}
const linked = () => fakeStore({ 'claudeLinks/uid1': { summary: { totalBalance: 1234 }, updatedAt: Date.now() - 120000, v: 1 } });

async function rpc(store, msg, path = `/mcp/${SECRET}`, fetchImpl) {
  const h = makeHandler({ store, fetchImpl });
  const res = await h(new Request('https://x.workers.dev' + path, { method: 'POST', body: JSON.stringify(msg) }), { ...env, SENTRY_TOKEN: fetchImpl ? 't' : undefined, SENTRY_ORG: 'o', SENTRY_PROJECT: 'p' });
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
}
const call = (store, name, args = {}, fetchImpl) => rpc(store, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, undefined, fetchImpl);

test('a wrong or missing secret gets "not found"', async () => {
  assert.equal((await rpc(linked(), { jsonrpc: '2.0', id: 1, method: 'ping' }, '/mcp/' + 'b'.repeat(40))).status, 404);
  assert.equal((await rpc(linked(), { jsonrpc: '2.0', id: 1, method: 'ping' }, '/')).status, 404);
  const h = makeHandler({ store: linked() });
  const res = await h(new Request(`https://x/mcp/short`, { method: 'POST', body: '{}' }), { ...env, CONNECTOR_SECRET: 'short' });
  assert.equal(res.status, 404, 'a short secret is never accepted');
});

test('initialize, tools/list, and a notification gets 202 with no body', async () => {
  const init = await rpc(linked(), { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.body.result.serverInfo.name, 'finance-flow');
  const list = await rpc(linked(), { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.body.result.tools.map((t) => t.name), ['get_finance_summary', 'add_transaction', 'add_transactions', 'list_pending_transactions', 'cancel_pending_transaction', 'get_app_issues']);
  assert.equal((await rpc(linked(), { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  assert.match(init.body.result.instructions, /screenshot/i, 'Claude is told how to handle screenshots');
  assert.match(init.body.result.instructions, /confirm/i, 'Claude asks before adding');
});

test('each person has their own link and their own queue (Cath and Bebi)', async () => {
  const CATH = 'c'.repeat(40);
  const BEBI = 'd'.repeat(40);
  const people = { CONNECTOR_USERS: JSON.stringify({ [CATH]: { uid: 'uidC', name: 'Cath' }, [BEBI]: { uid: 'uidB', name: 'Bebi' }, ['e'.repeat(10)]: { uid: 'uidX' } }) };
  const store = fakeStore({ 'claudeLinks/uidC': { summary: {}, updatedAt: Date.now(), v: 1 }, 'claudeLinks/uidB': { summary: {}, updatedAt: Date.now(), v: 1 } });
  const h = makeHandler({ store });
  const send = (secret, args, extra = {}) =>
    h(new Request(`https://x/mcp/${secret}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_transaction', arguments: args } }) }), { ...people, ...extra });
  assert.equal((await send(CATH, { label: 'Jollibee', amount: 300 })).status, 200);
  assert.equal((await send(BEBI, { label: 'Grab', amount: 150 })).status, 200);
  const keys = Object.keys(store.docs).filter((k) => k.includes('/queue/'));
  assert.equal(keys.filter((k) => k.startsWith('claudeLinks/uidC/queue/')).length, 1);
  assert.equal(keys.filter((k) => k.startsWith('claudeLinks/uidB/queue/')).length, 1);
  const bebiEntry = store.docs[keys.find((k) => k.startsWith('claudeLinks/uidB/'))];
  assert.equal(bebiEntry.label, 'Grab');
  assert.equal(bebiEntry.via, 'Bebi');
  assert.equal((await send('e'.repeat(10), { label: 'x', amount: 1 })).status, 404, 'a short secret is never accepted');
  assert.equal((await send('f'.repeat(40), { label: 'x', amount: 1 })).status, 404);
  assert.equal((await send('{', { label: 'x', amount: 1 }, { CONNECTOR_USERS: '{' })).status, 404, 'a broken list lets no one in');
  // The older single-person setup keeps working next to the list.
  assert.equal((await send(SECRET, { label: 'x', amount: 1 }, env)).status, 200);
});

test('add_transactions queues a whole screenshot at once and reports the bad ones', async () => {
  const store = linked();
  const r = await call(store, 'add_transactions', {
    transactions: [
      { label: 'Jollibee', amount: 320, date: '2026-12-01', account: 'Gcash', category: 'Food' },
      { label: 'Salary', amount: 20000, direction: 'in', date: '2026-12-01' },
      { label: 'Bad', amount: -5 },
      { label: 'Meralco', amount: 2450.5 },
    ],
  });
  assert.notEqual(r.body.result.isError, true);
  const out = JSON.parse(r.body.result.content[0].text);
  assert.equal(out.queued, 3);
  assert.equal(out.notQueued, 1);
  assert.equal(out.problems[0].index, 2);
  const queued = Object.keys(store.docs).filter((k) => k.startsWith('claudeLinks/uid1/queue/'));
  assert.equal(queued.length, 3);
  assert.equal(store.docs['claudeLinks/uid1/queue/q2'].direction, 'in');
  // Too many at once, none at all, and Connect to Claude off are all refused.
  const tooMany = await call(linked(), 'add_transactions', { transactions: Array.from({ length: 31 }, (_, i) => ({ label: 'x' + i, amount: 1 })) });
  assert.equal(tooMany.body.result.isError, true);
  assert.equal((await call(linked(), 'add_transactions', { transactions: [] })).body.result.isError, true);
  assert.match((await call(fakeStore(), 'add_transactions', { transactions: [{ label: 'x', amount: 1 }] })).body.result.content[0].text, /Connect to Claude is off/);
});

test('add_transactions stops at the queue limit', async () => {
  const docs = { 'claudeLinks/uid1': { summary: {}, updatedAt: Date.now(), v: 1 } };
  for (let i = 0; i < 99; i++) docs[`claudeLinks/uid1/queue/old${i}`] = { label: 'o', amount: 1 };
  const store = fakeStore(docs);
  const out = JSON.parse((await call(store, 'add_transactions', { transactions: [{ label: 'a', amount: 1 }, { label: 'b', amount: 2 }] })).body.result.content[0].text);
  assert.equal(out.queued, 1);
  assert.match(out.problems[0].why, /queue is full/);
});

test('the summary is read, with how old it is', async () => {
  const r = await call(linked(), 'get_finance_summary');
  const s = JSON.parse(r.body.result.content[0].text);
  assert.equal(s.totalBalance, 1234);
  assert.equal(s.sharedMinutesAgo, 2);
  const off = await call(fakeStore(), 'get_finance_summary');
  assert.equal(off.body.result.isError, true);
});

test('add_transaction queues a checked entry; list and cancel work', async () => {
  const store = linked();
  const r = await call(store, 'add_transaction', { label: ' Lunch ', amount: 250.456, account: 'Wallet' });
  const out = JSON.parse(r.body.result.content[0].text);
  assert.equal(out.queued, true);
  const saved = store.docs['claudeLinks/uid1/queue/q1'];
  assert.equal(saved.label, 'Lunch');
  assert.equal(saved.amount, 250.46);
  assert.equal(saved.direction, 'out');
  const pending = JSON.parse((await call(store, 'list_pending_transactions')).body.result.content[0].text);
  assert.equal(pending.length, 1);
  await call(store, 'cancel_pending_transaction', { id: 'q1' });
  assert.equal(store.docs['claudeLinks/uid1/queue/q1'], undefined);
  const bad = await call(store, 'cancel_pending_transaction', { id: '../x' });
  assert.equal(bad.body.result.isError, true);
});

test('add_transaction refuses bad entries, and when Connect to Claude is off', async () => {
  for (const args of [{ amount: 5 }, { label: 'x', amount: 0 }, { label: 'x', amount: '5' }, { label: 'x', amount: 5, direction: 'saving' }, { label: 'x', amount: 5, date: '2999-01-01' }]) {
    const r = await call(linked(), 'add_transaction', args);
    assert.equal(r.body.result.isError, true, JSON.stringify(args));
  }
  const off = await call(fakeStore(), 'add_transaction', { label: 'x', amount: 5 });
  assert.match(off.body.result.content[0].text, /Connect to Claude is off/);
});

test('get_app_issues reads unresolved Sentry issues', async () => {
  let asked = '';
  const fetchImpl = async (url, init) => {
    asked = url;
    assert.equal(init.headers.authorization, 'Bearer t');
    return new Response(JSON.stringify([{ title: 'TypeError: x is undefined', culprit: 'HomeScreen', level: 'error', count: '3', userCount: 1, firstSeen: 'a', lastSeen: 'b', permalink: 'l' }]));
  };
  const r = await call(linked(), 'get_app_issues', { limit: 5 }, fetchImpl);
  assert.match(asked, /projects\/o\/p\/issues\/\?query=is:unresolved/);
  assert.equal(JSON.parse(r.body.result.content[0].text)[0].times, 3);
  const none = await call(linked(), 'get_app_issues');
  assert.equal(none.body.result.isError, true);
});

test('get_app_issues without Sentry reads the reports the app sent (Cath, 2026-12-23)', async () => {
  const rows = [{ kind: 'slowTap', screen: 'Savings', tap: 'pots-add', times: 3, worstMs: 900 }, { kind: 'freeze', screen: 'Home', tap: '', times: 1, worstMs: 500 }];
  const store = fakeStore({ 'claudeLinks/uidB': { summary: { appHealth: { app: '3.12.0', rows } }, updatedAt: Date.now(), v: 1 } });
  const secret = 'd'.repeat(40);
  const ask = async () => {
    const res = await makeHandler({ store })(new Request(`https://x/mcp/${secret}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_app_issues', arguments: { limit: 1 } } }) }), { CONNECTOR_USERS: JSON.stringify({ [secret]: { uid: 'uidB', name: 'Bebi' } }) });
    return (await res.json()).result;
  };
  const got = JSON.parse((await ask()).content[0].text);
  assert.equal(got.appVersion, '3.12.0');
  assert.deepEqual(got.reports, [rows[0]]);
  delete store.docs['claudeLinks/uidB'].summary.appHealth;
  assert.equal((await ask()).isError, true);
});

test('checkEntry: today is Philippine time', () => {
  assert.equal(todayIn(8, new Date('2026-11-28T17:00:00Z')), '2026-11-29');
  assert.equal(checkEntry({ label: 'x', amount: 1 }, '2026-11-29').entry.date, '2026-11-29');
});

test('the Google sign-in note is signed with the server key (RS256)', async () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const sa = { client_email: 'c@p.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
  const jwt = await signJwt(sa, 1000);
  const [h, p, s] = jwt.split('.');
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).scope, 'https://www.googleapis.com/auth/datastore');
  const v = createVerify('RSA-SHA256');
  v.update(`${h}.${p}`);
  assert.ok(v.verify(publicKey, Buffer.from(s, 'base64url')));
});

test('Firestore values go both ways', () => {
  const x = { a: 1, b: 2.5, c: 'x', d: [true, null], e: { f: 'g' } };
  assert.deepEqual(fromFields(toFields(x)), x);
});

// Shared queues (Cath, 2026-12-10): one Claude account, mostly one phone. Either phone picks up
// rows from either link, exactly once, and a row picked up (then maybe deleted) never comes back.
const CATH = 'c'.repeat(40);
const BEBI = 'd'.repeat(40);
const shareEnv = {
  CONNECTOR_USERS: JSON.stringify({ [CATH]: { uid: 'uidC', name: 'Cath' }, [BEBI]: { uid: 'uidB', name: 'Bebi' } }),
  CONNECTOR_SHARE: JSON.stringify([['uidC', 'uidB']]),
};
const household = () => fakeStore({ 'claudeLinks/uidC': { summary: {}, updatedAt: Date.now(), v: 1 }, 'claudeLinks/uidB': { summary: {}, updatedAt: Date.now(), v: 1 } });
const queueOf = (store, uid) => Object.keys(store.docs).filter((k) => k.startsWith(`claudeLinks/${uid}/queue/`)).map((k) => k.split('/').pop());
async function shared(store, secret, name, args, env = shareEnv) {
  const h = makeHandler({ store });
  const res = await h(new Request(`https://x/mcp/${secret}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env);
  return (await res.json()).result;
}

test('shared household: a row sent with either link waits in both queues, with the same id', async () => {
  const store = household();
  await shared(store, CATH, 'add_transactions', { transactions: [{ label: 'Tap to Pay', amount: 110 }, { label: 'QR', amount: 201 }] });
  await shared(store, BEBI, 'add_transaction', { label: 'Grab', amount: 150 });
  assert.equal(queueOf(store, 'uidC').length, 3);
  assert.deepEqual(queueOf(store, 'uidC').sort(), queueOf(store, 'uidB').sort());
  const one = store.docs[`claudeLinks/uidB/queue/${queueOf(store, 'uidB')[0]}`];
  assert.deepEqual(one.to.sort(), ['uidB', 'uidC']);
  // Bebi's Connect to Claude off: only Cath's queue gets it.
  delete store.docs['claudeLinks/uidB'];
  await shared(store, CATH, 'add_transaction', { label: 'Solo', amount: 5 });
  assert.equal(queueOf(store, 'uidC').length, 4);
  assert.equal(queueOf(store, 'uidB').length, 3);
  // Without CONNECTOR_SHARE nothing is shared (as before).
  const alone = household();
  await shared(alone, CATH, 'add_transaction', { label: 'x', amount: 1 }, { CONNECTOR_USERS: shareEnv.CONNECTOR_USERS });
  assert.equal(queueOf(alone, 'uidB').length, 0);
});

test('shared household: once one phone picks a row up, the other copy is removed (never added again)', async () => {
  const store = household();
  await shared(store, CATH, 'add_transaction', { label: 'Tap to Pay', amount: 560 });
  const [id] = queueOf(store, 'uidC');
  const created = store.docs[`claudeLinks/uidC/queue/${id}`].createdAt;
  // Nobody picked it up: nothing is removed.
  assert.equal(await cleanShared(store, ['uidC', 'uidB'], created + SETTLE_MS + 1), 0);
  // Bebi's phone picks it up (deletes its own copy).
  delete store.docs[`claudeLinks/uidB/queue/${id}`];
  assert.equal(await cleanShared(store, ['uidC', 'uidB'], created + 1000), 0, 'too new: maybe still being written');
  assert.equal(await scheduled(shareEnv, { store, now: created + SETTLE_MS + 1 }), 1);
  assert.equal(queueOf(store, 'uidC').length, 0);
  assert.equal(await scheduled({}, { store }), 0, 'nothing to do without CONNECTOR_SHARE');
});

test('shared household: cancelling removes every copy', async () => {
  const store = household();
  await shared(store, BEBI, 'add_transaction', { label: 'Oops', amount: 9 });
  const [id] = queueOf(store, 'uidB');
  await shared(store, CATH, 'cancel_pending_transaction', { id });
  assert.equal(queueOf(store, 'uidB').length + queueOf(store, 'uidC').length, 0);
});
