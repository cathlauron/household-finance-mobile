import React from 'react';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { TouchableOpacity } from '../src/components/Tap';
import { currentHealth, noteError, noteScreen, startHealth, stopHealth, timedTap } from '../src/health/health';

// App health reports (Cath, 2026-12-23): a tap that keeps the app busy is noted by screen and
// button, a quick one isn't, and the button still does its job.
const busy = (ms: number) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {}
};
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });

afterAll(stopHealth);

test('before it starts, a tap just runs', () => {
  const run = jest.fn();
  timedTap('x', undefined, run, 1);
  expect(run).toHaveBeenCalledWith(1);
  expect(currentHealth().rows).toEqual([]);
});

test('a slow tap is noted, a quick one is not, and names stay out', async () => {
  await startHealth();
  noteScreen('Savings');
  const quick = jest.fn();
  render(
    <>
      <TouchableOpacity testID="pots-add" onPress={() => busy(350)}><Text>Slow</Text></TouchableOpacity>
      <TouchableOpacity testID="pots-quick" onPress={quick}><Text>Quick</Text></TouchableOpacity>
      <TouchableOpacity accessibilityLabel="Pay Mama Cath" onPress={() => busy(350)}><Text>Mama Cath</Text></TouchableOpacity>
    </>
  );
  fireEvent.press(screen.getByTestId('pots-quick'));
  await settle();
  expect(quick).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByTestId('pots-add'));
  await settle();
  fireEvent.press(screen.getByText('Mama Cath'));
  await settle();
  const rows = currentHealth().rows.filter((r) => r.kind === 'slowTap');
  expect(rows.map((r) => [r.screen, r.tap]).sort()).toEqual([['Savings', 'a button'], ['Savings', 'pots-add']]);
  expect(rows[0].worstMs).toBeGreaterThanOrEqual(340);
  expect(JSON.stringify(currentHealth())).not.toContain('Mama');
});

test('a button with an error still shows its error, and the next tap still works', async () => {
  expect(() => timedTap('x', undefined, () => { throw new Error('boom'); })).toThrow('boom');
  await settle();
  const ok = jest.fn();
  timedTap('x', undefined, ok);
  expect(ok).toHaveBeenCalled();
});

test('errors are noted and kept on the phone', async () => {
  noteError(new TypeError("Cannot read property 'x' of undefined"), false);
  expect(currentHealth().rows.some((r) => r.kind === 'error' && r.detail.startsWith('TypeError'))).toBe(true);
  await act(async () => { await new Promise((r) => setTimeout(r, 3200)); });
  expect(await AsyncStorage.getItem('health:rows')).toContain('TypeError');
});
