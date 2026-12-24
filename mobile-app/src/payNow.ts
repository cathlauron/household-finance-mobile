// Cath, 2026-12-24 (To-Pay as one list): Pay on a row opens the pay sheet right there, without
// opening the item's page first. The row asks; the one pay sheet on To-Pay listens
// (components/PayNowHost.tsx), so the lists aren't redrawn when it opens or closes.
export type PayTarget = { kind: 'bill' | 'debt' | 'loan'; id: string };

let listener: ((t: PayTarget) => void) | null = null;

export function onPayNow(l: (t: PayTarget) => void): () => void {
  listener = l;
  return () => {
    if (listener === l) listener = null;
  };
}

export function payNow(kind: PayTarget['kind'], id: string): void {
  listener?.({ kind, id });
}
