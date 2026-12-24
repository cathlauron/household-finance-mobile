// B-153 (Cath's phone, 2026-12-24: 0.6 s freeze on coming back to the app: "drew Home page, drew
// Home, drew Transactions, drew All to pay"). Pages you aren't looking at take a change one at a
// time, after the page you're on has drawn, instead of all of them in one go with it.
export const FIRST_TURN_MS = 400;
export const NEXT_TURN_MS = 120;

const waiting = new Map<object, () => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function next() {
  timer = null;
  const [first] = waiting;
  if (!first) return;
  waiting.delete(first[0]);
  if (waiting.size) timer = setTimeout(next, NEXT_TURN_MS);
  first[1]();
}

// Waits for its turn. A page already in line keeps its place and takes the newest change, so
// changes in a row never hold it back.
export function takeTurn(page: object, job: () => void): void {
  waiting.set(page, job);
  if (!timer) timer = setTimeout(next, FIRST_TURN_MS);
}
export function leaveTurn(page: object): void {
  waiting.delete(page);
}
