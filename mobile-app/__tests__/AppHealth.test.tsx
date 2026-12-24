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

test('B-141: a slow button says what ran during it', async () => {
  const { drew } = require('../src/health/steps');
  timedTap('pay-from-confirm', undefined, () => { const until = Date.now() + 340; while (Date.now() < until); drew('Payment page'); });
  await settle();
  const row = currentHealth().rows.find((r) => r.tap === 'pay-from-confirm');
  expect(row?.detail).toContain('drew Payment page');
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

// 2026-12-24: "Home froze" didn't say when or why. A freeze now says if the app had just been
// opened and what ran meanwhile, in fixed words only.
test('a freeze says when it was and what the app was doing', async () => {
  const { timed, drew, forgetSteps, whatRan } = require('../src/health/steps');
  forgetSteps();
  noteScreen('Home');
  await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
  await act(async () => {
    timed('locking data', () => busy(500));
    drew('Home');
    busy(150);
    await new Promise((r) => setTimeout(r, 300));
  });
  const row = currentHealth().rows.find((r) => r.kind === 'freeze' && r.screen === 'Home');
  expect(row?.detail).toMatch(/^(just opened|in use): mostly locking data, drew Home$/);

  // Quick pieces of work don't count, and neither does anything outside the freeze.
  forgetSteps();
  timed('quick', () => 1);
  const now = Date.now();
  expect(whatRan(now - 500, now, now - 60_000, 0)).toBe('in use: nothing known');
  expect(whatRan(now - 500, now, now - 60_000, now - 2000)).toBe('came back: nothing known');
  expect(whatRan(now - 500, now, now - 3000, 0)).toBe('just opened: nothing known');
  expect(timed('x', () => 7)).toBe(7);
  expect(() => timed('x', () => { throw new Error('boom'); })).toThrow('boom');
});
