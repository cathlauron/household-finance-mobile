import React from 'react';
import { StyleSheet } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';

// B-133 (Cath, 2026-12-23: "the date today does not align with the other dates"): in the year
// view the numbers are one text per weekday, whose lines shrank with the text size (93% on
// Medium) and grew with the phone's own font size, while today's number is placed by itself.
const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/authFirebase', () => ({ getCurrentFirebaseUser: () => null }));
jest.mock('../src/DataContext', () => ({ useData: () => ({ model: null }), withTimeout: (p: any) => p }));

test.each(['small', 'medium', 'large'] as const)("year view, %s text: today's number sits on its row, like the others", (size) => {
  require('../src/textSize').setTextSize(size);
  const { MiniMonth } = require('../src/screens/CalendarScreen');
  const now = new Date();
  const width = 112;
  const cell = width / 7;
  render(<ThemeProvider><MiniMonth year={now.getFullYear()} month={now.getMonth()} width={width} onOpen={() => {}} /></ThemeProvider>);
  const column = screen.getAllByText(/\n/, { normalizer: (x: string) => x })[0];
  const today = screen.getByTestId('year-today');
  const [c, t] = [StyleSheet.flatten(column.props.style), StyleSheet.flatten(today.props.style)];
  const week = Math.floor((now.getDate() + new Date(now.getFullYear(), now.getMonth(), 1).getDay() - 1) / 7);
  // Where today's row really is in the columns, against where its number is drawn.
  expect(Math.abs(week * (c.lineHeight as number) - (t.top as number))).toBeLessThan(0.6);
  expect(Math.abs((c.lineHeight as number) - cell)).toBeLessThan(0.11);
  expect(t.lineHeight).toBe(c.lineHeight);
  // The phone's own font size would stretch the rows too.
  expect(column.props.allowFontScaling).toBe(false);
  expect(today.props.allowFontScaling).toBe(false);
});
