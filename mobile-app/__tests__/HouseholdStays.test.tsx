import React, { useEffect } from 'react';
import { Text, AppState } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import CryptoJS from 'crypto-js';

// H-99 (Cath, 2026-12-08): her phone and Casimir's ended up in two different households and
// nothing clearly said so. The live listener turned a phone into a personal profile on signs
// that can be passing: a cache-only snapshot, or a "permission denied" that the server doesn't
// back up.

const mockPersonalKey = CryptoJS.enc.Hex.parse('11'.repeat(32));
const mockHouseholdKey = CryptoJS.enc.Hex.parse('22'.repeat(32));
function mockLock(key: any, data: any) {
  const C = require('crypto-js');
  const iv = C.enc.Hex.parse('33'.repeat(16));
  return '33'.repeat(16) + ':' + C.AES.encrypt(JSON.stringify(data), key, { iv }).toString();
}

const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
const mockAuth = { tokenOk: false };
jest.mock('../src/authFirebase', () => ({
  getCurrentFirebaseUser: () => ({ uid: 'u1' }),
  requireCurrentUid: () => 'u1',
  refreshSignInToken: async () => {
    if (!mockAuth.tokenOk) throw new Error('auth/network-request-failed');
  },
}));
jest.mock('../src/usernameClaim', () => ({ ensureUsernameClaim: () => {} }));
jest.mock('../src/pushNotifications', () => ({ rescheduleBillNotifications: async () => {} }));
jest.mock('../src/cloudBackup', () => ({ saveProfileCloudBackup: async () => 0, loadProfileCloudBackup: async () => null }));
jest.mock('../src/recovery', () => ({ deleteRecoveryKey: async () => {} }));
jest.mock('../src/linking', () => ({ cancelLinkCode: async () => {}, finishHostLink: async () => null }));
jest.mock('expo-network', () => ({
  addNetworkStateListener: () => ({ remove: () => {} }),
  getNetworkStateAsync: async () => ({ isConnected: true, isInternetReachable: true }),
}));
jest.mock('../src/encryption', () => {
  const C = require('crypto-js');
  return {
    deriveKey: () => C.enc.Hex.parse('11'.repeat(32)),
    generateSalt: async () => '44'.repeat(16),
    encryptJSON: async (key: any, data: any) => {
      const iv = C.enc.Hex.parse('33'.repeat(16));
      return '33'.repeat(16) + ':' + C.AES.encrypt(JSON.stringify(data), key, { iv }).toString();
    },
    decryptJSON: (key: any, payload: string) => {
      const [ivHex, ct] = payload.split(':');
      const json = C.AES.decrypt(ct, key, { iv: C.enc.Hex.parse(ivHex) }).toString(C.enc.Utf8);
      if (!json) throw new Error('wrong key');
      return JSON.parse(json);
    },
  };
});
jest.mock('../src/storage', () => ({
  ...jest.requireActual('../src/storage'),
  loadProfilesIndex: async () => [{ username: 'cath', householdId: 'h1', salt: 'aa' }],
  loadEncryptedProfileData: async () => null,
  saveEncryptedProfileData: async () => {},
  saveCachedHouseholdKey: async () => {},
  loadHouseholdPendingBase: async () => null,
  saveHouseholdPendingBase: async () => {},
}));
jest.mock('../src/keyChain', () => ({
  ...jest.requireActual('../src/keyChain'),
  catchUpKey: async (_h: string, key: any) => ({ changed: false, key, version: 0 }),
  noteHouseholdReaders: () => {},
}));
jest.mock('../src/householdPartsSync', () => ({
  ...jest.requireActual('../src/householdPartsSync'),
  afterLoad: async () => {},
  afterSave: async () => {},
}));


const mockListen: { onUpdate?: any; onError?: any } = {};
const mockServer: { read: () => Promise<any> } = { read: async () => ({ exists: true, members: ['u1', 'u2'] }) };
jest.mock('../src/household', () => ({
  ...jest.requireActual('../src/household'),
  loadWrappedHouseholdKey: async () => ({ householdId: 'h1', wrappedKey: mockLock(mockPersonalKey, { k: '22'.repeat(32) }) }),
  loadHouseholdDoc: async () => ({ data: mockLock(mockHouseholdKey, { ...require('../src/defaultModel').defaultModel(), bills: [{ id: 'b1', name: 'Meralco', recurringType: 'monthly', dueDate: { day: '15' }, cycles: [] }] }), layout: 0 }),
  getHouseholdMemberCount: async () => 2,
  subscribeToHousehold: (_id: string, onUpdate: any, onError: any) => {
    mockListen.onUpdate = onUpdate;
    mockListen.onError = onError;
    return () => {};
  },
  readHouseholdFromServer: () => mockServer.read(),
  deleteWrappedHouseholdKey: async () => {
    mockDeleted.push('key');
  },
  deleteHousehold: async () => {
    mockDeleted.push('household');
  },
}));
const mockDeleted: string[] = [];

function Probe() {
  const { useData } = require('../src/DataContext');
  const { loadModel, isLinked } = useData();
  useEffect(() => {
    loadModel('cath', mockPersonalKey).catch(() => {});
  }, []);
  return <Text>{isLinked ? 'linked' : 'not linked'}</Text>;
}
async function open() {
  const { DataProvider } = require('../src/DataContext');
  render(
    <DataProvider>
      <Probe />
    </DataProvider>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  expect(screen.getByText('linked')).toBeTruthy();
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
const denied = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });

beforeEach(() => {
  mockDeleted.length = 0;
  mockAuth.tokenOk = false;
  mockServer.read = async () => ({ exists: true, members: ['u1', 'u2'] });
});

test('H-99: an offline cache saying "no such household" keeps the phone in the household', async () => {
  await open();
  await act(async () => { await mockListen.onUpdate(null, { fromCache: true }); });
  await settle();
  expect(screen.getByText('linked')).toBeTruthy();
  expect(mockDeleted).toEqual([]);
});

test('H-99: a cached member list with only this phone does not dissolve or delete the household', async () => {
  await open();
  await act(async () => { await mockListen.onUpdate({ members: ['u1'], owner: 'u1' }, { fromCache: true }); });
  await settle();
  expect(screen.getByText('linked')).toBeTruthy();
  expect(mockDeleted).toEqual([]);
});

test('H-99: a passing "permission denied" (sign-in token not ready) keeps the phone in the household', async () => {
  await open();
  await act(async () => { await mockListen.onError(denied()); });
  await settle();
  expect(screen.getByText('linked')).toBeTruthy();
  expect(mockDeleted).toEqual([]);
});

test('really removed by the owner (the server says so, fresh token): the phone leaves, with a clear message', async () => {
  const { Alert } = require('react-native');
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  mockAuth.tokenOk = true;
  mockServer.read = async () => { throw denied(); };
  await open();
  await act(async () => { await mockListen.onError(denied()); });
  await settle();
  expect(screen.getByText('not linked')).toBeTruthy();
  expect(alert).toHaveBeenCalledWith('You left the shared household', expect.stringContaining('no longer part of this household'));
});
