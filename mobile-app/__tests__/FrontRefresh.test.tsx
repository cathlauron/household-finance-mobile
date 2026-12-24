import React, { useEffect } from 'react';
import { Text, AppState } from 'react-native';
import { act, render, screen } from '@testing-library/react-native';
import CryptoJS from 'crypto-js';

// H-96 (Cath, 2026-12-03: her phone often didn't show what her partner added). The live link
// to the household can miss the partner's save (the phone pauses it while the app is put away,
// or it never started). Coming back to the front now reads the household again.

const mockPersonalKey = CryptoJS.enc.Hex.parse('11'.repeat(32));
const mockHouseholdKey = CryptoJS.enc.Hex.parse('22'.repeat(32));
function mockLock(key: any, data: any, start = '33') {
  const C = require('crypto-js');
  const iv = C.enc.Hex.parse(start.repeat(16));
  return start.repeat(16) + ':' + C.AES.encrypt(JSON.stringify(data), key, { iv }).toString();
}

const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/authFirebase', () => ({ getCurrentFirebaseUser: () => ({ uid: 'u1' }), requireCurrentUid: () => 'u1' }));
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

// The online household. The live link never delivers anything (it missed the partner's save).
const mockOnline: { text: string } = { text: '' };
jest.mock('../src/household', () => ({
  ...jest.requireActual('../src/household'),
  loadWrappedHouseholdKey: async () => ({ householdId: 'h1', wrappedKey: mockLock(mockPersonalKey, { k: '22'.repeat(32) }) }),
  loadHouseholdDoc: async () => ({ data: mockOnline.text, layout: 0 }),
  getHouseholdMemberCount: async () => 2,
  subscribeToHousehold: () => () => {},
}));

const bill = (id: string, name: string) => ({ id, name, recurringType: 'monthly', dueDate: { day: '15' }, cycles: [] });
function household(bills: any[], start?: string) {
  const { defaultModel } = require('../src/defaultModel');
  const m = defaultModel();
  m.bills = bills;
  return mockLock(mockHouseholdKey, m, start);
}

let mockShown: any;
function Probe() {
  const { useData } = require('../src/DataContext');
  const { loadModel, model } = useData();
  mockShown = model;
  useEffect(() => {
    loadModel('cath', mockPersonalKey).catch(() => {});
  }, []);
  return <Text>{model ? (model.bills || []).map((b: any) => b.name).join(',') || 'EMPTY' : 'loading'}</Text>;
}

test("H-96: coming back to the front shows the partner's newest changes, even if the live link missed them", async () => {
  const listeners: ((s: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, fn: (s: string) => void) => {
    listeners.push(fn);
    return { remove: () => {} };
  }) as any);
  mockOnline.text = household([bill('b1', 'Meralco')]);
  const { DataProvider } = require('../src/DataContext');
  render(
    <DataProvider>
      <Probe />
    </DataProvider>,
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });
  expect(screen.getByText('Meralco')).toBeTruthy();

  // The partner adds a bill while Cath's app is put away.
  mockOnline.text = household([bill('b1', 'Meralco'), bill('b2', 'Water')]);
  await act(async () => {
    listeners.forEach((fn) => fn('background'));
    listeners.forEach((fn) => fn('active'));
    await new Promise((r) => setTimeout(r, 50));
  });
  expect(screen.getByText('Meralco,Water')).toBeTruthy();
});

// B-137 (Cath's phone, 2026-12-24: Home freezes just after opening): each time the household was
// read again, a whole new copy of the same data redrew every screen, the hidden ones too.
test('reading the household again with nothing new keeps the same copy, so no screen redraws', async () => {
  const listeners: ((s: string) => void)[] = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_e: string, fn: (s: string) => void) => {
    listeners.push(fn);
    return { remove: () => {} };
  }) as any);
  const back = async () => act(async () => {
    listeners.forEach((fn) => fn('background'));
    listeners.forEach((fn) => fn('active'));
    await new Promise((r) => setTimeout(r, 50));
  });
  mockOnline.text = household([bill('b1', 'Meralco'), bill('b2', 'Water')]);
  const { DataProvider } = require('../src/DataContext');
  render(<DataProvider><Probe /></DataProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  const before = mockShown;
  expect(before.bills.length).toBe(2);

  // Saved again by the other phone, with the same contents (locked again, so another text).
  mockOnline.text = household([bill('b1', 'Meralco'), bill('b2', 'Water')], '55');
  await back();
  expect(mockShown).toBe(before);

  // One new bill: it shows, and the others stay the copies they were.
  mockOnline.text = household([bill('b0', 'Rent'), bill('b1', 'Meralco'), bill('b2', 'Water')], '66');
  await back();
  expect(mockShown.bills.map((b: any) => b.name)).toEqual(['Rent', 'Meralco', 'Water']);
  expect(mockShown.bills[1]).toBe(before.bills[0]);
  expect(mockShown.bills[2]).toBe(before.bills[1]);
});
