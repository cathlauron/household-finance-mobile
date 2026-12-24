// What the app was working on (Cath's phone, 2026-12-24: "Home froze" alone doesn't say why).
// Heavy pieces of work and screen redraws leave their fixed name here for a moment; a freeze
// report then says which of them ran during it. Only fixed words from the code, never data.
type Step = { name: string; at: number; ms: number };
const KEEP = 80;
const STEP_COUNTS_MS = 40; // shorter pieces of work are not what froze it
const NAMES = 5;
export const JUST_OPENED_MS = 15_000;
export const CAME_BACK_MS = 10_000;

let steps: Step[] = [];
const add = (s: Step) => {
  steps.push(s);
  if (steps.length > KEEP * 2) steps = steps.slice(-KEEP);
};

// Runs a piece of work and remembers how long it took.
export function timed<T>(name: string, run: () => T): T {
  const at = Date.now();
  try {
    return run();
  } finally {
    const ms = Date.now() - at;
    if (ms >= STEP_COUNTS_MS) add({ name, at, ms });
  }
}

// A screen is drawing itself (called while it draws, so it must stay this cheap).
export function drew(screen: string): void {
  add({ name: `drew ${screen}`, at: Date.now(), ms: 0 });
}

// The words for a freeze between two moments: when it was, then what ran, longest first.
export function whatRan(from: number, to: number, startedAt: number, cameBackAt: number): string {
  const when = from - startedAt < JUST_OPENED_MS ? 'just opened' : cameBackAt && from - cameBackAt < CAME_BACK_MS ? 'came back' : 'in use';
  const total = new Map<string, number>();
  for (const s of steps) {
    if (s.at + s.ms < from || s.at > to) continue;
    total.set(s.name, (total.get(s.name) ?? 0) + s.ms);
  }
  const ran = [...total].sort((a, b) => b[1] - a[1]).slice(0, NAMES);
  if (!ran.length) return `${when}: nothing known`;
  const [top, ms] = ran[0];
  const names = ran.map(([n]) => n);
  if (ms * 2 >= to - from) names[0] = `mostly ${top}`;
  return `${when}: ${names.join(', ')}`;
}

export function forgetSteps(): void {
  steps = [];
}
