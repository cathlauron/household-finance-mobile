import React from 'react';
import { render } from '@testing-library/react-native';
import { ThemeProvider } from '../src/ThemeContext';
import UndoPayment from '../src/components/UndoPayment';

// B-140, 2026-12-24: right after paying, the note said "16 more minutes" (Undo lasts 15).
test('the Undo note never says more than 15 minutes', () => {
  const s = render(<ThemeProvider><UndoPayment loggedAt={Date.now() + 4000} label="Undo" onUndo={() => {}} testID="u" /></ThemeProvider>);
  expect(s.getByText(/Undo is there for 15 more minutes/)).toBeTruthy();
});
