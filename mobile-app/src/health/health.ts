// App health reports (2026-12-23): the phone side. Watches for slow taps, freezes, errors and the
// app closing by itself, and keeps a short list on this phone (healthLog.ts says what's in it).
// It never leaves the phone unless Connect to Claude is on (ClaudeLinkSync shares it).
//
// It must not cause lag itself: nothing here redraws anything, and the list is only written to
// the phone when something happened.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Updates from 'expo-updates';
import { APP_VERSION } from '../appVersion';
import { whatRan } from './steps';
import { addEvent, closedReasons, FREEZE_MS, healthReport, readRows, safeErrorText, safeScreen, safeStack, safeTapName, SLOW_TAP_MS } from './healthLog';
import type { HealthEvent, HealthReport, HealthRow, PhoneExit } from './healthLog';

const ROWS_KEY = 'health:rows';
const OPEN_KEY = 'health:open'; // there while the app is on screen
const SEEN_KEY = 'health:exitsSeen';
const BEAT_MS = 250; // not a motion: how often the freeze watch looks
const TAP_COUNTS_MS = 5000; // a freeze this soon after a tap names that tap

// A small update keeps the version number, so its own id (its first part) is added to tell the
// reports from before and after it apart.
const APP = (() => {
  try {
    return !Updates.isEmbeddedLaunch && Updates.updateId ? `${APP_VERSION} update ${Updates.updateId.slice(0, 8)}` : APP_VERSION;
  } catch {
    return APP_VERSION;
  }
})();
const startedAt = Date.now(); // the app's code began running
let cameBackAt = 0;

let rows: HealthRow[] = [];
let started = false;
let screen = 'Opening';
let lastTap = { name: '', at: 0 };
let measuring = 0;
let measuredUntil = 0;
let writing: ReturnType<typeof setTimeout> | null = null;

const flush = (): Promise<void> => {
  if (writing) clearTimeout(writing);
  writing = null;
  return AsyncStorage.setItem(ROWS_KEY, JSON.stringify(rows)).catch(() => {});
};

function note(e: Omit<HealthEvent, 'app' | 'at'> & { at?: number }) {
  if (!started) return;
  rows = addEvent(rows, { screen, ...e, app: APP, at: e.at ?? Date.now() });
  if (!writing) writing = setTimeout(() => void flush(), 3000);
}

export const currentHealth = (): HealthReport => healthReport(rows, APP, Date.now());

// On screen now. (The phone can say nothing yet while the app is opening: that counts too.)
const inUse = () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive';

const markOpen = () => {
  if (inUse()) AsyncStorage.setItem(OPEN_KEY, JSON.stringify({ at: Date.now(), screen })).catch(() => {});
};

export function noteScreen(name: string | null | undefined) {
  if (!started || !name || name === screen) return;
  screen = safeScreen(name);
  markOpen();
}

// Runs a button's action and times how long the app stays busy because of it: the action itself
// plus the redraw after it. Slide animations run on another thread and don't count.
export function timedTap<A extends unknown[]>(testID: unknown, label: unknown, run: (...a: A) => void, ...args: A): void {
  if (!started) return run(...args);
  const from = Date.now();
  const where = screen;
  const tap = safeTapName(testID, label);
  lastTap = { name: tap, at: from };
  measuring += 1;
  try {
    run(...args);
  } finally {
    requestAnimationFrame(() =>
      setTimeout(() => {
        measuring -= 1;
        const now = Date.now();
        measuredUntil = now;
        // Left the app in the middle (a photo, a share sheet): the time says nothing.
        if (now - from >= SLOW_TAP_MS && inUse() && leftAt < from) note({ kind: 'slowTap', screen: where, tap, detail: whatRan(from, now, startedAt, cameBackAt), ms: now - from });
      }, 0)
    );
  }
}

let beat: ReturnType<typeof setInterval> | null = null;
let lastBeat = 0;
let leftAt = 0;
function startBeat() {
  if (beat) return;
  lastBeat = Date.now();
  beat = setInterval(() => {
    const now = Date.now();
    const late = now - lastBeat - BEAT_MS;
    const since = lastBeat;
    lastBeat = now;
    // Over a minute is the phone sleeping, not a freeze.
    if (late < FREEZE_MS || late > 60_000 || !inUse()) return;
    if (measuring > 0 || measuredUntil >= since) return; // the slow tap already says it
    note({ kind: 'freeze', tap: since - lastTap.at < TAP_COUNTS_MS ? lastTap.name : '', detail: whatRan(since, now, startedAt, cameBackAt), ms: late });
  }, BEAT_MS);
}
function stopBeat() {
  if (beat) clearInterval(beat);
  beat = null;
}

export function noteError(error: unknown, fatal: boolean) {
  const e = error as { name?: unknown; message?: unknown; stack?: unknown } | null;
  const where = safeStack(e?.stack);
  note({ kind: 'error', tap: Date.now() - lastTap.at < TAP_COUNTS_MS ? lastTap.name : '', detail: `${fatal ? 'closed the app: ' : ''}${safeErrorText(e?.name, e?.message)}${where ? ` | ${where}` : ''}` });
}

type ExitInfo = { recentExits(): Promise<PhoneExit[]> };
async function readExits(): Promise<PhoneExit[] | null> {
  try {
    const mod = Platform.OS === 'android' && Number(Platform.Version) >= 30 ? requireOptionalNativeModule<ExitInfo>('FFExitInfo') : null;
    return mod ? await mod.recentExits() : null;
  } catch {
    return null;
  }
}

async function lookBack(openText: string | null) {
  let open: { at: number; screen?: string } | null = null;
  try {
    open = openText ? JSON.parse(openText) : null;
  } catch {}
  const seen = Number(await AsyncStorage.getItem(SEEN_KEY)) || 0;
  const now = Date.now();
  const found = closedReasons(await readExits(), open, seen);
  await AsyncStorage.setItem(SEEN_KEY, String(now));
  // The first time ever there's nothing to compare with: older exits are from before this.
  if (!seen) return;
  found.forEach((f) => note({ kind: 'closed', screen: open?.screen ?? 'unknown', tap: '', detail: f.detail, at: f.at }));
}

export async function startHealth(): Promise<void> {
  if (started) return;
  started = true;

  const g = globalThis as any;
  const before = g.ErrorUtils?.getGlobalHandler?.();
  g.ErrorUtils?.setGlobalHandler?.((error: unknown, fatal?: boolean) => {
    try {
      noteError(error, !!fatal);
    } catch {}
    if (!fatal || !before) return before?.(error, fatal);
    // The app is about to close: save the note first, but never hold it up for long.
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      before(error, fatal);
    };
    setTimeout(go, 300);
    void flush().then(go);
  });
  if (!__DEV__) {
    g.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id: number, error: unknown) => noteError(error, false) });
  }

  AppState.addEventListener('change', (s) => {
    if (s === 'active') {
      if (leftAt) cameBackAt = Date.now();
      markOpen();
      startBeat();
      return;
    }
    leftAt = Date.now();
    stopBeat();
    AsyncStorage.removeItem(OPEN_KEY).catch(() => {});
    if (writing) void flush();
  });
  if (inUse()) startBeat();

  try {
    const [saved, open] = await Promise.all([AsyncStorage.getItem(ROWS_KEY), AsyncStorage.getItem(OPEN_KEY)]);
    // Anything noted while the phone was still reading is added to what was saved.
    const early = rows;
    rows = readRows(saved);
    early.forEach((r) => (rows = [...rows, r]));
    markOpen();
    // While developing, every reload looks like the app closing.
    if (!__DEV__) await lookBack(open);
  } catch {}
}

// For the checks: stops the freeze watch and its timers.
export function stopHealth() {
  stopBeat();
  if (writing) clearTimeout(writing);
  writing = null;
  started = false;
}
