// H-96 (Cath's yes, 2026-12-03): the quiet sign-in after the app opens from the phone's copy.
//
// A remembered account opens straight from the copy saved on the phone. Its live link to the
// household (seeing the other phone's changes, sending this phone's waiting changes) only
// starts once this quiet sign-in has worked. It used to be tried ONCE: if that one try failed
// (a weak signal right as the app opened), nothing tried again until the phone went fully
// offline and came back, so the phone kept showing an old copy and kept its own changes.
//
// Now it keeps trying until it works: again every minute, and straight away whenever the app
// comes back to the front or the connection comes back (kick).
//
// No React or Firebase here, so the logic checks can run this file directly.

export const QUIET_SIGN_IN_RETRY_MS = 60_000;

export type QuietSignInTry = () => Promise<'linked' | 'stop'>;
// 'linked': signed in and the live link has started (done, no more tries).
// 'stop':   signed in, but this phone must not go on (e.g. it was signed out from another
//           phone): no more tries.
// throws:   not signed in this time (offline, slow, a server hiccup): tried again later.

export type QuietSignIn = {
  kick: () => void; // try now (app back in front, connection back), unless done or busy
  stop: () => void; // signed out / another account opened: no more tries
  isDone: () => boolean;
};

export function startQuietSignIn(
  attempt: QuietSignInTry,
  opts: {
    retryMs?: number;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (t: unknown) => void;
  } = {}
): QuietSignIn {
  const retryMs = opts.retryMs ?? QUIET_SIGN_IN_RETRY_MS;
  const setTimer = opts.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = opts.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  let done = false;
  let busy = false;
  let timer: unknown = null;

  function cancelTimer() {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  }
  function tryNow() {
    if (done || busy) return;
    cancelTimer();
    busy = true;
    Promise.resolve()
      .then(attempt)
      .then(
        () => {
          done = true; // 'linked' or 'stop': either way nothing more to try
        },
        () => {
          // Not this time: try again in a minute (or sooner, on a kick).
          if (!done) timer = setTimer(tryNow, retryMs);
        }
      )
      .finally(() => {
        busy = false;
      });
  }

  tryNow();
  return {
    kick: tryNow,
    stop: () => {
      done = true;
      cancelTimer();
    },
    isDone: () => done,
  };
}
