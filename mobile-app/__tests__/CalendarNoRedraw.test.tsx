import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// B-134 (Cath, 2026-12-23: the Calendar lags): every month near the screen was redrawn, all its
// days, each time the app synced or its connection note changed, with nothing new to show.
let mockModel: any;
let mockDraws = 0;
const mockListeners = new Set<() => void>();
const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/authFirebase', () => ({ getCurrentFirebaseUser: () => null }));
jest.mock('../src/calendarBands', () => {
  const real = jest.requireActual('../src/calendarBands');
  return { ...real, layoutWeek: (...a: any[]) => { mockDraws += 1; return real.layoutWeek(...a); } };
});
jest.mock('../src/DataContext', () => ({
  useData: () => {
    const R = require('react');
    const [, again] = R.useState(0);
    R.useEffect(() => {
      const l = () => again((n: number) => n + 1);
      mockListeners.add(l);
      return () => { mockListeners.delete(l); };
    }, []);
    return { model: mockModel, getModel: () => mockModel, saveModel: async () => {} };
  },
  withTimeout: (p: any) => p,
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), setOptions: jest.fn(), addListener: () => () => {}, goBack: jest.fn() }),
  useRoute: () => ({ params: {} }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

test('the months are redrawn when the data changes, not on every sync note', async () => {
  mockModel = defaultModel();
  const Calendar = require('../src/screens/CalendarScreen').default;
  render(<ThemeProvider><Calendar /></ThemeProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
  expect(mockDraws).toBeGreaterThan(0);
  const before = mockDraws;
  await act(async () => { mockListeners.forEach((l) => l()); });
  expect(mockDraws).toBe(before);
  const now = new Date();
  const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-10`;
  mockModel = { ...mockModel, manualTransactions: [{ id: 't', date: iso, label: 'Lunch', amount: 50, direction: 'out', owner: 'shared' }] };
  await act(async () => { mockListeners.forEach((l) => l()); });
  expect(mockDraws).toBeGreaterThan(before);
  expect(screen.getAllByLabelText(/ 10, 1 item$/).length).toBeGreaterThan(0);
});
