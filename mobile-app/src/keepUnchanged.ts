// B-137 (Cath's phone, 2026-12-24: Home still freezes just after opening). Reading the household
// again makes a whole new copy of it, and every screen that is built (also the hidden ones)
// redrew itself, even when nothing in it had changed. This gives back the copy the screens
// already have when the two say the same, and otherwise reuses each part that is the same, so
// only what really changed is drawn again.
//
// It only decides which copy is shown. What it returns always saves to exactly the same text as
// `next` (fields in the same order too, because syncing compares that text), and neither copy is
// changed.
const isPlain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const idOf = (v: unknown): unknown => (isPlain(v) ? v.id : undefined);

function keepList(prev: unknown[], next: unknown[]): unknown[] {
  // Rows are matched by their id, so one new row on top doesn't make all the others look new.
  let byId: Map<unknown, unknown> | null = null;
  let same = prev.length === next.length;
  const out = next.map((item, i) => {
    let before = prev[i];
    const id = idOf(item);
    if (id !== undefined && idOf(before) !== id) {
      byId ??= new Map(prev.map((p) => [idOf(p), p]));
      before = byId.get(id);
    }
    const kept = keepUnchanged(before, item);
    if (kept !== prev[i]) same = false;
    return kept;
  });
  return same ? prev : out;
}

export function keepUnchanged<T>(prev: unknown, next: T): T {
  if (Object.is(prev, next)) return next;
  if (Array.isArray(prev) && Array.isArray(next)) return keepList(prev, next) as T;
  if (!isPlain(prev) || !isPlain(next)) return next;
  // A field that is there but undefined is the same as one that isn't there (saving drops it).
  const keys = Object.keys(next).filter((k) => next[k] !== undefined);
  const before = Object.keys(prev).filter((k) => prev[k] !== undefined);
  let same = before.length === keys.length && before.every((k, i) => k === keys[i]);
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    out[k] = keepUnchanged(prev[k], next[k]);
    if (out[k] !== prev[k] && !Object.is(out[k], prev[k])) same = false;
  }
  return (same ? prev : out) as T;
}
