import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import { defaultModel } from '../src/defaultModel';

// B-135 (Cath, 2026-12-23: the Calendar lags): tapping a date redrew every day of the month.
let mockDays = 0;
const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/authFirebase', () => ({ getCurrentFirebaseUser: () => null }));
jest.mock('../src/components/AppText', () => {
  const real = jest.requireActual('../src/components/AppText');
  const R = require('react');
  return { ...real, Text: (p: any) => { if (typeof p.children === 'number') mockDays += 1; return R.createElement(real.Text, p); } };
});

test('tapping a date redraws that date and the one picked before, not the month', () => {
  const { MonthGrid } = require('../src/screens/CalendarScreen');
  const press = jest.fn();
  const model = { ...defaultModel(), manualTransactions: [{ id: 't', date: '2026-10-14', label: 'Lunch', amount: 50, direction: 'out', owner: 'shared' }] };
  const at = (selectedDay: number, m: any = model) => (
    <ThemeProvider>
      <MonthGrid model={m} year={2026} month={9} mode="compact" rowHeight={62} selectedDay={selectedDay} onDayPress={press} onGreyPress={press} poppingDay={null} />
    </ThemeProvider>
  );
  const bold = (d: number) => {
    const t = screen.getAllByText(String(d))[0];
    return [t.props.style].flat(9).some((x: any) => x && x.fontWeight === '800');
  };
  render(at(5));
  expect(mockDays).toBeGreaterThan(30);
  expect(bold(5)).toBe(true);
  mockDays = 0;
  screen.rerender(at(14));
  expect(mockDays).toBe(2);
  expect(bold(14)).toBe(true);
  expect(bold(5)).toBe(false);
  // New data still shows.
  expect(screen.getByLabelText('October 14, 1 item')).toBeTruthy();
  screen.rerender(at(14, { ...model, manualTransactions: [...model.manualTransactions, { ...model.manualTransactions[0], id: 'u', label: 'Taxi' }] }));
  expect(screen.getByLabelText('October 14, 2 items')).toBeTruthy();
});
