// Finance Flow connector for Claude (Cloudflare Worker, free plan). Claude's custom connector
// URL is https://<worker>.workers.dev/mcp/<secret>. Anyone without a known secret gets 404.
//
// People (2026-12-09, Cath and Bebi): each person has their own secret and so their own link,
// and their own queue (claudeLinks/{uid}/queue), which their own phone picks up.
//   CONNECTOR_USERS = {"<secret>": {"uid": "<uid>", "name": "Cath"}, ...}
// The older single-person setup still works: CONNECTOR_SECRET + FINANCE_FLOW_UID.
import { makeFirestore } from './firestore.js';
import { handleRpc, makeTools } from './mcp.js';
import { cleanShared, othersFor, shareGroups } from './share.js';

function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Which person a secret belongs to, or null. Every secret must be at least 32 characters.
export function personFor(secret, env) {
  let people = {};
  if (env.CONNECTOR_USERS) {
    try {
      people = JSON.parse(env.CONNECTOR_USERS) || {};
    } catch {
      people = {};
    }
  }
  if (env.CONNECTOR_SECRET && env.FINANCE_FLOW_UID) people = { ...people, [env.CONNECTOR_SECRET]: { uid: env.FINANCE_FLOW_UID, name: '' } };
  let found = null;
  for (const [known, person] of Object.entries(people)) {
    // Compare every secret (no early exit), so timing doesn't tell which one was close.
    if (known.length >= 32 && same(secret, known) && person && typeof person.uid === 'string' && person.uid) found = person;
  }
  return found;
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function makeHandler(deps = {}) {
  return async function fetchHandler(request, env) {
    const url = new URL(request.url);
    const m = url.pathname.match(/^\/mcp\/([^/]+)\/?$/);
    const person = m ? personFor(m[1], env) : null;
    if (!person) return new Response('Not found', { status: 404 });
    if (request.method === 'GET' || request.method === 'DELETE') return new Response(null, { status: 405, headers: { allow: 'POST' } });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST' } });
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400);
    }
    const store =
      deps.store ||
      makeFirestore({ projectId: env.FIREBASE_PROJECT_ID, serviceAccount: JSON.parse(env.FIREBASE_SERVICE_ACCOUNT), fetchImpl: deps.fetchImpl });
    const tools = makeTools({
      store,
      uid: person.uid,
      who: person.name || '',
      others: othersFor(person.uid, env),
      sentry: { token: env.SENTRY_TOKEN, org: env.SENTRY_ORG, project: env.SENTRY_PROJECT, host: env.SENTRY_HOST },
      fetchImpl: deps.fetchImpl,
    });
    const batch = Array.isArray(body) ? body : [body];
    const answers = (await Promise.all(batch.map((msg) => handleRpc(msg, tools)))).filter(Boolean);
    if (!answers.length) return new Response(null, { status: 202 });
    return json(Array.isArray(body) ? answers : answers[0]);
  };
}

// Every 2 minutes (wrangler.toml): remove copies of rows one phone already picked up.
export async function scheduled(env, deps = {}) {
  const groups = shareGroups(env).filter((g) => g.length > 1);
  if (!groups.length) return 0;
  const store = deps.store || makeFirestore({ projectId: env.FIREBASE_PROJECT_ID, serviceAccount: JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) });
  let removed = 0;
  for (const g of groups) removed += await cleanShared(store, g, deps.now || Date.now());
  return removed;
}

export default {
  fetch: makeHandler(),
  scheduled: (event, env, ctx) => ctx.waitUntil(scheduled(env)),
};
