// H-99 (Cath's yes, 2026-12-08): a phone must never leave the household by mistake.
//
// What happened: Cath's and Casimir's phones ended up in two different households and
// nothing told them; it looked like a sync problem. The live listener turned a phone into a
// personal profile (and removed its household key) on signs that can be passing:
//   - a "permission denied" from the listener (e.g. the sign-in token not ready yet, or
//     expired while the phone was offline), and
//   - a snapshot that came from the phone's own cache, not the server (offline, the cache
//     can say "no such household" or show an old member list).
// The notice it showed lived only on the Profile page, in memory, so it was easy to miss.
//
// Now: cache-only snapshots never unlink, and a "permission denied" is checked against the
// server with a fresh sign-in token first. Only a clear answer from the server unlinks:
// the household is gone, or this person is no longer in it.
//
// No React or Firebase here, so the logic checks can run this file directly.

export type HouseholdLook = {
  exists: boolean;
  members: string[];
  fromCache: boolean;
};

export type LeaveDecision = 'stay' | 'dissolved' | 'removed' | 'alone';

// What a live snapshot means for this phone. Only a server answer may unlink.
export function decideFromSnapshot(look: HouseholdLook, myUid: string): LeaveDecision {
  if (look.fromCache) return 'stay';
  if (!look.exists) return 'dissolved';
  if (!look.members.includes(myUid)) return 'removed';
  if (look.members.length === 1 && look.members[0] === myUid) return 'alone';
  return 'stay';
}

export type ConfirmDeps = {
  myUid: () => string | null; // signed in now?
  refreshToken: () => Promise<void>; // a fresh sign-in token (throws offline / signed out)
  readFromServer: () => Promise<{ exists: boolean; members: string[] }>; // throws { code }
};

const isDenied = (e: any) => e?.code === 'permission-denied' || /permission|denied/i.test(e?.message || '');

// After the live listener said "permission denied". 'stay' means: keep this phone linked
// and listen again later (offline, not signed in yet, or the server says it's fine).
export async function confirmAfterDenied(deps: ConfirmDeps): Promise<LeaveDecision> {
  const uid = deps.myUid();
  if (!uid) return 'stay';
  try {
    await deps.refreshToken();
  } catch {
    return 'stay'; // can't prove anything without a working sign-in
  }
  try {
    const look = await deps.readFromServer();
    return decideFromSnapshot({ ...look, fromCache: false }, uid);
  } catch (e) {
    // Denied again, with a fresh token, straight from the server: really not a member now
    // (removed by the owner, or the household was deleted). Anything else: stay.
    return isDenied(e) ? 'removed' : 'stay';
  }
}
