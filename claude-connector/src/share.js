// Shared queues (Cath, 2026-12-10): Cath and Bebi share one household, one Claude account and
// mostly one phone. A row sent with either link is written, with the same id, to the queue of
// every member in the group whose Connect to Claude is on, so whichever phone opens first picks
// it up. The transaction id comes from the queue id, so a second phone never adds it again.
// Once one phone has picked a row up, the copies left in the other queues are removed here
// (every 2 minutes, and when Claude lists the queue), so a row deleted in the app never comes back.
//   CONNECTOR_SHARE = [["<uid 1>", "<uid 2>"]]
export const SETTLE_MS = 2 * 60 * 1000; // a copy is only cleaned up once it is this old

export function shareGroups(env) {
  try {
    const g = JSON.parse(env.CONNECTOR_SHARE || '[]');
    return Array.isArray(g) ? g.filter((x) => Array.isArray(x)).map((x) => x.filter((u) => typeof u === 'string' && u)) : [];
  } catch {
    return [];
  }
}

export function othersFor(uid, env) {
  const out = new Set();
  for (const g of shareGroups(env)) if (g.includes(uid)) g.forEach((u) => u !== uid && out.add(u));
  return [...out];
}

export function newId() {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return [...bytes].map((b) => abc[b % abc.length]).join('');
}

// Removes the copies of rows that one phone in the group already picked up (or that were cancelled).
export async function cleanShared(store, group, nowMs = Date.now()) {
  const seen = new Map(); // id -> { in: Set(uid), to: [uid], createdAt }
  for (const u of group) {
    const list = await store.list(`claudeLinks/${u}/queue`, 300);
    for (const e of list) {
      const s = seen.get(e.id) || { in: new Set(), to: Array.isArray(e.to) ? e.to : [u], createdAt: e.createdAt || 0 };
      s.in.add(u);
      seen.set(e.id, s);
    }
  }
  let removed = 0;
  for (const [id, s] of seen) {
    if (s.to.length < 2 || nowMs - s.createdAt < SETTLE_MS) continue;
    if (s.to.every((u) => s.in.has(u))) continue; // nobody has picked it up yet
    for (const u of s.in) {
      await store.remove(`claudeLinks/${u}/queue/${id}`);
      removed += 1;
    }
  }
  return removed;
}
