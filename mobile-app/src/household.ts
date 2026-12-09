// ============================================================
// Household Finance App — Household linking (Checkpoint 9.2a)
// ============================================================
// This file has no UI of its own — it's the encryption + Firestore
// "plumbing" that a future screen (Checkpoint 9.2b) will call into
// to actually link two profiles together.
//
// How linking works, in plain terms:
// 1. One random secret key ("household key") is generated once.
// 2. That key gets wrapped (encrypted) separately for each linked
//    person, using their own password-derived key — so two people
//    with two different passwords can each unlock the same shared
//    household key.
// 3. The real household data (bills, debts, everything) is encrypted
//    with that shared household key and saved to Firestore, so both
//    phones can read/decrypt the same data.
// 4. Firestore never sees anything unencrypted, same as local storage.
//
// Firestore layout used here:
//   households/{householdId}      -> { data: <encrypted household data> }
//   householdKeys/{username}      -> { householdId, wrappedKey }
// ============================================================

import CryptoJS from 'crypto-js';
import * as Crypto from 'expo-crypto';
import { doc, getDoc, getDocFromServer, setDoc, deleteDoc, updateDoc, arrayUnion, arrayRemove, deleteField, onSnapshot, runTransaction, serverTimestamp } from 'firebase/firestore';
import { KeyChangedError } from './keyChain';
import { db } from './firebase';
import { encryptJSON, decryptJSON, bytesToHex } from './encryption';
import { requireCurrentUid, getCurrentFirebaseUser } from './authFirebase';

// A short random ID identifying one shared household in Firestore —
// not secret, just a "which document" pointer (like a folder name).
export async function generateHouseholdId(): Promise<string> {
  const bytes = await Crypto.getRandomBytesAsync(12);
  return bytesToHex(bytes);
}

// The actual shared secret used to encrypt/decrypt the household's data.
// Generated once, when a household is first created.
export async function generateHouseholdKey(): Promise<CryptoJS.lib.WordArray> {
  const bytes = await Crypto.getRandomBytesAsync(32);
  return CryptoJS.enc.Hex.parse(bytesToHex(bytes));
}

// Encrypts the household key using one person's own password-derived key,
// so it can be safely stored/sent and only that person can unwrap it.
export async function wrapHouseholdKey(
  householdKey: CryptoJS.lib.WordArray,
  personalKey: CryptoJS.lib.WordArray
): Promise<string> {
  return encryptJSON(personalKey, { k: householdKey.toString(CryptoJS.enc.Hex) });
}

// Reverses wrapHouseholdKey — throws if personalKey is wrong (e.g. wrong
// password), same behavior as decryptJSON itself.
export function unwrapHouseholdKey(
  wrapped: string,
  personalKey: CryptoJS.lib.WordArray
): CryptoJS.lib.WordArray {
  const { k } = decryptJSON<{ k: string }>(personalKey, wrapped);
  return CryptoJS.enc.Hex.parse(k);
}

// ---- Firestore: the shared, encrypted household data itself ----

// Used the FIRST time a household is created. Records the creator's Firebase
// uid in a `members` list — this is what the security rules check to decide
// who's allowed to read/write this household's data.
export async function createHouseholdData(
  householdId: string,
  encryptedPayload: string,
  creatorUsername?: string
): Promise<void> {
  const uid = requireCurrentUid();
  const memberUsernames: Record<string, string> = creatorUsername ? { [uid]: creatorUsername } : {};
  await setDoc(doc(db, 'households', householdId), {
    data: encryptedPayload,
    updatedAt: Date.now(),
    members: [uid],
    owner: uid,
    memberUsernames,
  });
}

// Used every time AFTER creation, to save updated household data (e.g. after
// an edit). Does not touch the `members` list — see addMemberToHousehold
// below for that.
export async function saveHouseholdData(householdId: string, encryptedPayload: string): Promise<void> {
  // K3: through the checked save, so a re-locked household gets its key number and stamp.
  await saveHouseholdDataChecked(householdId, async () => encryptedPayload);
}

// Version 2.1 (merge before save): reads what is online now and writes in one step, so a
// save from another phone can't slip in between. `build` gets the online text (or null)
// and returns the text to write, e.g. this phone's change merged with the online copy.
// Returns the text that was written.
// K3 / K5 step 5: `keyVersion` is the key number the text is locked with. If the household
// has been re-locked with a newer key, nothing is written (KeyChangedError): the caller
// picks up the new key and tries again, instead of writing over the re-locked copy. After a
// re-lock every save carries the key number and a "now" stamp (the rules check both).
export async function saveHouseholdDataChecked(
  householdId: string,
  build: (onlineData: string | null) => Promise<string>,
  keyVersion?: number
): Promise<string> {
  const ref = doc(db, 'households', householdId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const d = snap.exists() ? snap.data() : {};
    const kv = typeof d.keyVersion === 'number' ? d.keyVersion : 0;
    if (keyVersion !== undefined && kv !== Math.max(0, keyVersion)) throw new KeyChangedError();
    const online = typeof d.data === 'string' ? (d.data as string) : null;
    const next = await build(online);
    const write: Record<string, unknown> = { data: next, updatedAt: Date.now() };
    if (kv > 0) {
      write.dataKv = kv;
      write.dataAt = serverTimestamp();
    }
    tx.set(ref, write, { merge: true });
    return next;
  });
}

// Adds the CURRENTLY signed-in user to an existing household's members list —
// call this when a second person links into an already-existing household.
// arrayUnion is safe to call even if the uid is already in the list (it
// won't create a duplicate).
// Security: the joiner names the invite code it used (lastJoinCode). Firestore only lets
// someone add themselves when that code is a live (under 15 minutes old) invite for THIS
// household, so knowing a household's ID alone is no longer enough to join it.
export async function addMemberToHousehold(householdId: string, username: string | undefined, joinCode: string): Promise<void> {
  const uid = requireCurrentUid();
  const updatePayload: Record<string, any> = {
    members: arrayUnion(uid),
    lastJoinCode: joinCode,
  };
  if (username) {
    updatePayload[`memberUsernames.${uid}`] = username;
  }
  await updateDoc(doc(db, 'households', householdId), updatePayload);
}

// Mirror image of addMemberToHousehold — removes the CURRENTLY signed-in
// user from a household's members list. Call this when a profile unlinks
// itself. The shared household data itself, and any other linked person,
// are left completely untouched — this only removes this one person's
// access to it.
export async function removeMemberFromHousehold(householdId: string): Promise<void> {
  const uid = requireCurrentUid();
  await updateDoc(doc(db, 'households', householdId), {
    members: arrayRemove(uid),
    [`memberUsernames.${uid}`]: deleteField(),
  });
}

// Lets the owner remove another member from the household.
export async function removeMemberByOwner(householdId: string, targetUid: string): Promise<void> {
  await updateDoc(doc(db, 'households', householdId), {
    members: arrayRemove(targetUid),
    [`memberUsernames.${targetUid}`]: deleteField(),
  });
}

// Removes the CURRENTLY signed-in owner and assigns ownership to an existing
// member in the same atomic Firestore update.
export async function leaveHouseholdAndTransferOwnership(
  householdId: string,
  newOwnerUid: string
): Promise<void> {
  const uid = requireCurrentUid();
  await updateDoc(doc(db, 'households', householdId), {
    members: arrayRemove(uid),
    owner: newOwnerUid,
    [`memberUsernames.${uid}`]: deleteField(),
  });
}

// Deletes the household document in Firestore when the household dissolves.
export async function deleteHousehold(householdId: string): Promise<void> {
  await deleteDoc(doc(db, 'households', householdId));
}

// Returns the raw encrypted string, or null if nothing's been saved yet.
// Callers decrypt it themselves with decryptJSON, using the household key.
export async function loadHouseholdData(householdId: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'households', householdId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return typeof data.data === 'string' ? data.data : null;
  } catch (e: any) {
    // A permission-denied or connection error here does NOT mean the
    // username/password was wrong - Firebase Auth already verified that
    // before this function was ever called. Swallowing it to null caused
    // the sign-in screen to falsely claim "Incorrect username or password"
    // right after the device came back online from being offline. Let it
    // propagate so the caller can show an accurate connection-related
    // message instead.
    throw e;
  }
}

// Version 2.1: like loadHouseholdData, plus how the household is stored online (layout).
// Errors are passed on to the caller in the same way.
export async function loadHouseholdDoc(householdId: string): Promise<{ data: string | null; layout: number }> {
  const snap = await getDoc(doc(db, 'households', householdId));
  if (!snap.exists()) return { data: null, layout: 0 };
  const d = snap.data();
  return { data: typeof d.data === 'string' ? d.data : null, layout: typeof d.layout === 'number' ? d.layout : 0 };
}

// Reads just the owner field off a household document — used client-side
// to decide whether the current user is allowed to invite/remove members.
// Returns null if the household doesn't exist or has no owner field yet
// (defensive default for any pre-A.7.6a household).
export async function getHouseholdOwner(householdId: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'households', householdId));
  if (!snap.exists()) return null;
  const data = snap.data();
  if (typeof data.owner === 'string' && data.owner) return data.owner;
  // Legacy household backfill (client-side only): treat first member as creator/owner
  if (Array.isArray(data.members) && data.members.length > 0 && typeof data.members[0] === 'string') {
    return data.members[0];
  }
  return null;
}

export async function getHouseholdMemberCount(householdId: string): Promise<number> {
  const snap = await getDoc(doc(db, 'households', householdId));
  if (!snap.exists()) return 0;
  const data = snap.data();
  return Array.isArray(data.members) ? data.members.length : 0;
}

export type HouseholdMemberInfo = {
  uid: string;
  username: string;
  isOwner: boolean;
};

export async function getHouseholdMembers(householdId: string): Promise<HouseholdMemberInfo[]> {
  const snap = await getDoc(doc(db, 'households', householdId));
  if (!snap.exists()) return [];
  const data = snap.data();
  const members: string[] = Array.isArray(data.members) ? data.members : [];
  const ownerUid: string | null = typeof data.owner === 'string' ? data.owner : members[0] ?? null;
  const usernames: Record<string, string> =
    typeof data.memberUsernames === 'object' && data.memberUsernames ? data.memberUsernames : {};

  return members.map((uid) => ({
    uid,
    username: usernames[uid] || (uid === ownerUid ? 'Owner' : 'Member'),
    isOwner: uid === ownerUid,
  }));
}

export type HouseholdDocSnapshot = {
  members: string[];
  owner: string;
  memberUsernames?: Record<string, string>;
  pendingRecoveryRequestId?: string | null;
  data?: string;
  updatedAt?: number;
  // Version 2.1: how the household is stored online (see householdPartsSync.ts).
  layout?: number;
  // K3 / K5: which app version each member's phone runs, the key number, and who has held
  // the current key (see keyChain.ts).
  memberVersions?: Record<string, unknown>;
  keyVersion?: number;
  keyMembers?: string[];
};

// H-99: the household's member list read straight from the server (never the phone's cache).
// Errors (permission denied, offline) are passed on.
export async function readHouseholdFromServer(householdId: string): Promise<{ exists: boolean; members: string[] }> {
  const snap = await getDocFromServer(doc(db, 'households', householdId));
  if (!snap.exists()) return { exists: false, members: [] };
  const d = snap.data();
  return { exists: true, members: Array.isArray(d.members) ? d.members : [] };
}

// Watches the household document live for membership changes, dissolutions, or revocations.
// H-99: `meta.fromCache` says the snapshot came from the phone's own cache, not the server
// (offline it can say "no such household"); such a snapshot must never unlink the phone.
export function subscribeToHousehold(
  householdId: string,
  onUpdate: (data: HouseholdDocSnapshot | null, meta: { fromCache: boolean }) => void,
  onError?: (error: Error) => void
): () => void {
  return onSnapshot(
    doc(db, 'households', householdId),
    (snap) => {
      const meta = { fromCache: !!snap.metadata?.fromCache };
      if (!snap.exists()) {
        onUpdate(null, meta);
        return;
      }
      const data = snap.data();
      onUpdate({
        members: Array.isArray(data.members) ? data.members : [],
        owner: typeof data.owner === 'string' ? data.owner : '',
        memberUsernames: typeof data.memberUsernames === 'object' ? data.memberUsernames : {},
        pendingRecoveryRequestId:
          typeof data.pendingRecoveryRequestId === 'string' ? data.pendingRecoveryRequestId : null,
        data: typeof data.data === 'string' ? data.data : undefined,
        updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
        layout: typeof data.layout === 'number' ? data.layout : undefined,
        memberVersions: data.memberVersions && typeof data.memberVersions === 'object' ? data.memberVersions : {},
        keyVersion: typeof data.keyVersion === 'number' ? data.keyVersion : 0,
        keyMembers: Array.isArray(data.keyMembers) ? data.keyMembers : undefined,
      }, meta);
    },
    (error) => {
      onError?.(error as Error);
    }
  );
}

// ---- Firestore: each linked person's own wrapped copy of the household key ----
// Keyed by username so a phone can look up "what household is this username
// linked to, and what's my wrapped key" from any device, using just the
// username + password (no separate device-pairing step needed).

export async function saveWrappedHouseholdKey(
  username: string,
  householdId: string,
  wrappedKey: string
): Promise<void> {
  const uid = requireCurrentUid();
  await setDoc(doc(db, 'householdKeys', username), {
    householdId,
    wrappedKey,
    updatedAt: Date.now(),
    ownerUid: uid,
  });
}

export async function loadWrappedHouseholdKey(
  username: string
): Promise<{ householdId: string; wrappedKey: string } | null> {
  try {
    const snap = await getDoc(doc(db, 'householdKeys', username));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (typeof data.householdId !== 'string' || typeof data.wrappedKey !== 'string') return null;
    // Security clean-up: a key saved before records carried an owner gets one now (only its
    // owner can read it, so whoever reads it here is the owner). Once every phone has done
    // this, the rules can stop allowing owner-less records.
    if (typeof data.ownerUid !== 'string') {
      const uid = getCurrentFirebaseUser()?.uid;
      if (uid) {
        setDoc(doc(db, 'householdKeys', username), { ownerUid: uid, updatedAt: Date.now() }, { merge: true }).catch(() => {});
      }
    }
    return { householdId: data.householdId, wrappedKey: data.wrappedKey };
  } catch (e: any) {
    const code = e?.code;
    const msg = e?.message || '';
    if (code === 'permission-denied' || /permission|denied/i.test(msg)) {
      return null;
    }
    throw e;
  }
}

// Used when unlinking a profile — removes just this username's wrapped key,
// leaving the shared household data and any other linked person untouched.
export async function deleteWrappedHouseholdKey(username: string): Promise<void> {
  await deleteDoc(doc(db, 'householdKeys', username));
}
