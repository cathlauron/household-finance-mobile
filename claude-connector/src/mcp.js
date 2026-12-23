// The MCP part: what Claude sees (tools) and what each one does. Kept apart from the Worker so
// the tests can run it with a pretend Firestore.

export const PROTOCOL_VERSION = '2025-06-18';
import { cleanShared, newId } from './share.js';

const MAX_PENDING = 100;
const MAX_BATCH = 30;
const OFF = 'Not added: Connect to Claude is off in the app (Settings › Backup & Data), or this person has not shared yet.';
const FULL = 'Not added: 100 entries are already waiting. Open the app so it picks them up.';

const entrySchema = {
  type: 'object',
  properties: {
    label: { type: 'string', description: 'What it was, e.g. "Lunch at Jollibee". Up to 80 characters.' },
    amount: { type: 'number', description: 'Amount in pesos, more than 0 (e.g. 250.5).' },
    direction: { type: 'string', enum: ['out', 'in'], description: '"out" for spending (default), "in" for money received.' },
    category: { type: 'string', description: 'Category name as in the app, e.g. "Groceries". Optional.' },
    account: { type: 'string', description: 'Account name exactly as in the summary, e.g. "Wallet". Optional; without it no balance changes until reviewed.' },
    date: { type: 'string', description: 'YYYY-MM-DD, today or earlier. Optional (default today).' },
    note: { type: 'string', description: 'Optional note, up to 300 characters.' },
  },
  required: ['label', 'amount'],
  additionalProperties: false,
};

export const TOOLS = [
  {
    name: 'get_finance_summary',
    description:
      'Read Finance Flow totals: account balances, total balance, Left to Spend until payday, this month in/out/saved, spending per category against its budget, and bills/debts/loans due before payday. Amounts are in the summary currency (usually PHP). Transactions themselves are not shared.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_transaction',
    description:
      'Queue a transaction for Finance Flow. The phone adds it next time the app opens, marked "To review" so the owner checks it. Use account names from get_finance_summary.',
    inputSchema: entrySchema,
  },
  {
    name: 'add_transactions',
    description:
      'Queue several transactions at once (up to 30), e.g. every row read from a screenshot of a bank, GCash or receipt. Same fields as add_transaction. Each entry is checked on its own; the answer says which were queued and which were not, and why.',
    inputSchema: {
      type: 'object',
      properties: { transactions: { type: 'array', items: entrySchema, minItems: 1, maxItems: 30 } },
      required: ['transactions'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_pending_transactions',
    description: 'List transactions queued with add_transaction that the phone has not picked up yet.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'cancel_pending_transaction',
    description: 'Remove a queued transaction before the phone picks it up. Cannot touch anything already in the app.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'], additionalProperties: false },
  },
  {
    name: 'get_app_issues',
    description:
      'Finance Flow problem reports from the app: slow taps, freezes, errors and the app closing by itself, with the screen, the button, how long and how often. No amounts or names. Use it to look for bugs, crashes and slow screens.',
    inputSchema: { type: 'object', properties: { limit: { type: 'number', description: 'How many (1-25, default 10).' } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
];

export const INSTRUCTIONS = [
  'Finance Flow household budget (amounts in pesos unless the summary says otherwise).',
  'Read totals with get_finance_summary. Check crashes with get_app_issues.',
  'Screenshots of transactions (bank or e-wallet history, receipts, GCash, Maya, cards): read every transaction in them.',
  'For each: label (the merchant or person, short), amount (a positive number), direction (out for spending and money sent, in for money received),',
  'date (YYYY-MM-DD; if the screenshot shows no year, use the current year, or last year when that date would be in the future), a category from the summary\'s categoryNames when one fits,',
  'and account: the account the screenshot is from, using an account name exactly as listed in get_finance_summary.',
  'Skip pending or failed rows, and transfers between two of the person\'s own accounts unless they ask.',
  'Show the list (date, label, amount, account) and ask once to confirm before adding; then add them all with add_transactions.',
  'Everything added waits under To review in the app, so the person can fix or remove it there.',
].join(' ');

const pad = (n) => String(n).padStart(2, '0');
// Philippine time (UTC+8) unless told otherwise, so "today" matches the phone.
export function todayIn(offsetHours = 8, now = new Date()) {
  const d = new Date(now.getTime() + offsetHours * 3600_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function checkEntry(a, today) {
  const errors = [];
  const label = typeof a.label === 'string' ? a.label.trim() : '';
  if (!label) errors.push('label is required');
  if (label.length > 80) errors.push('label is longer than 80 characters');
  if (typeof a.amount !== 'number' || !Number.isFinite(a.amount) || a.amount <= 0 || a.amount > 100_000_000) errors.push('amount must be a number above 0');
  const direction = a.direction ?? 'out';
  if (direction !== 'out' && direction !== 'in') errors.push('direction must be "out" or "in"');
  if (a.date !== undefined && (typeof a.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(a.date) || a.date > today)) errors.push('date must be YYYY-MM-DD, today or earlier');
  for (const [k, max] of [['category', 40], ['account', 60], ['note', 300]]) {
    if (a[k] !== undefined && (typeof a[k] !== 'string' || a[k].length > max)) errors.push(`${k} must be text up to ${max} characters`);
  }
  if (errors.length) return { errors };
  const entry = { label, amount: Math.round(a.amount * 100) / 100, direction, date: a.date || today, createdAt: Date.now() };
  for (const k of ['category', 'account', 'note']) if (a[k] && a[k].trim()) entry[k] = a[k].trim();
  return { entry };
}

const textResult = (value, isError = false) => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
  ...(isError ? { isError: true } : {}),
});

export function makeTools({ store, uid, who = '', others = [], sentry, fetchImpl = fetch, now = () => new Date() }) {
  const linkPath = `claudeLinks/${uid}`;
  // Who asked Claude (shown nowhere yet; kept with the entry for the phone).
  const stamp = (entry) => (who ? { ...entry, via: who.slice(0, 40) } : entry);
  const queuePath = `${linkPath}/queue`;
  // Every queue a new row goes to: this person's, plus each household member (CONNECTOR_SHARE)
  // whose Connect to Claude is on. Same id everywhere, so it is only ever added once.
  async function targets() {
    const out = [uid];
    for (const o of others) if (await store.get(`claudeLinks/${o}`)) out.push(o);
    return out;
  }
  async function enqueue(entry, to) {
    if (to.length < 2) return store.create(queuePath, stamp(entry));
    const id = newId();
    for (const t of to) await store.put(`claudeLinks/${t}/queue`, id, stamp({ ...entry, to }));
    return id;
  }
  return {
    async get_finance_summary() {
      const doc = await store.get(linkPath);
      if (!doc || !doc.summary) return textResult('No summary yet. In the app: Settings › Backup & Data › Connect to Claude, then open the app once while online.', true);
      const ageMin = doc.updatedAt ? Math.round((now().getTime() - doc.updatedAt) / 60000) : null;
      return textResult({ ...doc.summary, sharedMinutesAgo: ageMin });
    },
    async add_transaction(args) {
      const { entry, errors } = checkEntry(args || {}, todayIn(8, now()));
      if (errors) return textResult(`Not added: ${errors.join('; ')}.`, true);
      const link = await store.get(linkPath);
      if (!link) return textResult(OFF, true);
      const pending = await store.list(queuePath, MAX_PENDING + 1);
      if (pending.length >= MAX_PENDING) return textResult(FULL, true);
      const id = await enqueue(entry, await targets());
      return textResult({ queued: true, id, entry, note: 'It appears in the app under To review next time the app opens.' });
    },
    async add_transactions(args) {
      const list = args && Array.isArray(args.transactions) ? args.transactions : null;
      if (!list || !list.length) return textResult('Not added: transactions must be a list with at least one entry.', true);
      if (list.length > MAX_BATCH) return textResult(`Not added: at most ${MAX_BATCH} at a time. Send the rest in another call.`, true);
      const link = await store.get(linkPath);
      if (!link) return textResult(OFF, true);
      const pending = await store.list(queuePath, MAX_PENDING + 1);
      let room = MAX_PENDING - pending.length;
      const to = await targets();
      const today = todayIn(8, now());
      const queued = [];
      const notQueued = [];
      for (let i = 0; i < list.length; i++) {
        const { entry, errors } = checkEntry(list[i] || {}, today);
        if (errors) {
          notQueued.push({ index: i, label: list[i] && list[i].label, why: errors.join('; ') });
          continue;
        }
        if (room <= 0) {
          notQueued.push({ index: i, label: entry.label, why: 'the queue is full; open the app so it picks up what is waiting' });
          continue;
        }
        const id = await enqueue(entry, to);
        room -= 1;
        queued.push({ id, date: entry.date, label: entry.label, amount: entry.amount, direction: entry.direction, account: entry.account ?? null });
      }
      return textResult({ queued: queued.length, notQueued: notQueued.length, entries: queued, problems: notQueued, note: 'They appear in the app under To review next time the app opens.' }, queued.length === 0);
    },
    async list_pending_transactions() {
      if (others.length) await cleanShared(store, [uid, ...others], now().getTime());
      const pending = await store.list(queuePath, MAX_PENDING);
      return textResult(pending.map(({ _createTime, to, ...e }) => e));
    },
    async cancel_pending_transaction(args) {
      const id = args && typeof args.id === 'string' ? args.id : '';
      if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return textResult('Not removed: id is not valid.', true);
      const doc = await store.get(`${queuePath}/${id}`);
      if (!doc) return textResult('Not found: it was already picked up by the app, or never queued.', true);
      const where = Array.isArray(doc.to) && doc.to.includes(uid) ? doc.to : [uid];
      for (const u of where) await store.remove(`claudeLinks/${u}/queue/${id}`);
      return textResult({ removed: id });
    },
    async get_app_issues(args) {
      // 2026-12-23 (Cath): the app sends its own reports with the summary; Sentry is optional.
      if (!sentry || !sentry.token || !sentry.org || !sentry.project) {
        const doc = await store.get(linkPath);
        const health = doc && doc.summary && doc.summary.appHealth;
        if (!health) return textResult('No app reports yet. They need Connect to Claude on and app version 3.12 or newer, opened once while online.', true);
        const max = Math.max(1, Math.min(25, Math.round((args && args.limit) || 10)));
        return textResult({ appVersion: health.app, reports: (health.rows || []).slice(0, max) });
      }
      const limit = Math.max(1, Math.min(25, Math.round((args && args.limit) || 10)));
      const url = `https://${sentry.host || 'sentry.io'}/api/0/projects/${encodeURIComponent(sentry.org)}/${encodeURIComponent(sentry.project)}/issues/?query=is:unresolved&sort=date&limit=${limit}`;
      const res = await fetchImpl(url, { headers: { authorization: `Bearer ${sentry.token}` } });
      if (!res.ok) return textResult(`Sentry answered ${res.status}.`, true);
      const issues = await res.json();
      return textResult(
        issues.slice(0, limit).map((i) => ({ title: i.title, where: i.culprit, level: i.level, times: Number(i.count), users: i.userCount, firstSeen: i.firstSeen, lastSeen: i.lastSeen, link: i.permalink }))
      );
    },
  };
}

// One JSON-RPC message in, the answer out (null for a notification, which gets no answer).
export async function handleRpc(msg, tools) {
  const id = msg && 'id' in msg ? msg.id : undefined;
  const reply = (result) => ({ jsonrpc: '2.0', id, result });
  const fail = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return fail(-32600, 'Invalid request');
  if (id === undefined) return null; // notifications/initialized and friends
  switch (msg.method) {
    case 'initialize':
      return reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'finance-flow', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: TOOLS });
    case 'tools/call': {
      const name = msg.params && msg.params.name;
      const fn = tools[name];
      if (!fn) return fail(-32602, `Unknown tool: ${name}`);
      try {
        return reply(await fn((msg.params && msg.params.arguments) || {}));
      } catch (e) {
        return reply(textResult(`Something went wrong: ${e && e.message ? e.message : 'unknown error'}`, true));
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}
