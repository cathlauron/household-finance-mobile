import React from 'react';
import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

// B-153 (Cath's phone, 2026-12-24: coming back froze Home while Transactions and To-Pay redrew
// with it): the page showing changes at once, the hidden ones one at a time after it.
const mockProxy = () => new Proxy({}, { get: (_t, k) => (k === '__esModule' ? true : () => ({})) });
jest.mock('firebase/firestore', () => mockProxy());
jest.mock('firebase/auth', () => mockProxy());
jest.mock('firebase/app', () => mockProxy());
jest.mock('../src/firebase', () => ({ db: {}, auth: {} }));

const { DataContext, QuietWhenHidden, useData } = require('../src/DataContext');
let drawn: string[] = [];
const Page = React.memo(function Page({ name }: { name: string }) {
  const { model } = useData();
  drawn.push(`${name} ${model}`);
  return <Text>{`${name} ${model}`}</Text>;
});
const app = (model: string, on: string, pages = ['Home', 'Transactions', 'To-Pay']) => (
  <DataContext.Provider value={{ model } as any}>
    {pages.map((p) => <QuietWhenHidden key={p} active={p === on}><Page name={p} /></QuietWhenHidden>)}
  </DataContext.Provider>
);
const pass = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

beforeEach(() => { jest.useFakeTimers(); drawn = []; });
afterEach(() => jest.useRealTimers());

test('B-153: a change draws the page showing first, then each hidden page on its own', async () => {
  // The same change object each time it is handed on, as the app does.
  const one = { model: 'old' }, two = { model: 'new' };
  const view = (v: any, on: string) => <DataContext.Provider value={v}>{['Home', 'Transactions', 'To-Pay'].map((p) => <QuietWhenHidden key={p} active={p === on}><Page name={p} /></QuietWhenHidden>)}</DataContext.Provider>;
  const s = render(view(one, 'Home'));
  await pass(2000);
  drawn = [];
  s.rerender(view(two, 'Home'));
  await act(async () => {});
  expect(s.getByText('Home new')).toBeTruthy();
  expect(drawn.filter((d) => !d.startsWith('Home'))).toEqual([]);
  await pass(400);
  expect(drawn.filter((d) => d.endsWith('new') && !d.startsWith('Home'))).toEqual(['Transactions new']);
  await pass(120);
  expect(s.getByText('To-Pay new')).toBeTruthy();
});

test('B-153: going to a page that is still waiting shows the newest at once, and changes in a row never hold it back', async () => {
  const s = render(app('a', 'Home'));
  await pass(2000);
  s.rerender(app('b', 'Home'));
  s.rerender(app('b', 'To-Pay'));
  expect(s.getByText('To-Pay b')).toBeTruthy();
  // A change every 100 ms: the hidden page still keeps up.
  for (const m of ['c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']) { s.rerender(app(m, 'To-Pay')); await pass(100); }
  expect(s.queryByText('Transactions b')).toBeNull();
  expect(s.queryByText('Transactions a')).toBeNull();
  await pass(2000);
  expect(s.getByText('Transactions j')).toBeTruthy();
  expect(s.getByText('Home j')).toBeTruthy();
});

test('B-153: a page that is closed while waiting is left alone', async () => {
  const s = render(app('a', 'Home'));
  await pass(2000);
  s.rerender(app('b', 'Home'));
  s.rerender(app('b', 'Home', ['Home', 'To-Pay']));
  await pass(2000);
  expect(s.getByText('To-Pay b')).toBeTruthy();
});
