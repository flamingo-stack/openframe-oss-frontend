// The held emails notice is optional: until the count answers it draws nothing at all. An empty wrapper in its place takes
// a gap of the page's column, and the list under it moves when the answer lands (CU-17tkuw6g5tv).

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HeldEmailsNotice } from './held-emails-notice';

const read = vi.hoisted(() => ({ count: null as number | null, pending: new Promise<never>(() => {}) }));

vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useLazyLoadQuery: () => {
    if (read.count === null) throw read.pending;
    return { heldEmailCount: read.count };
  },
}));
vi.mock('@/app/hooks/use-feature-flag', () => ({ useFeatureFlagGate: () => 'on' }));

let container: HTMLDivElement;
let root: Root;
const render = async () => {
  await act(() => Promise.resolve(root.render(<HeldEmailsNotice className="pb-4" />)));
};

beforeEach(() => {
  read.count = null;
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

it('draws nothing while the count is read', async () => {
  await render();
  expect(container.innerHTML).toBe('');
});

it('draws nothing at 0 and the notice while any email is held', async () => {
  read.count = 0;
  await render();
  expect(container.innerHTML).toBe('');

  act(() => root.unmount());
  root = createRoot(container);
  read.count = 3;
  await render();
  expect(container.textContent).toContain('3 emails are waiting for review');
});
