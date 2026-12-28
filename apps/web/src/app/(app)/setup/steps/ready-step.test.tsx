/** The wizard's last screen: its one button leads to Mingo, or home for an admin without Mingo (RBAC, CU-17tkuw6b73x). */

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { ReadyStep } from './ready-step';

vi.mock('@flamingo-stack/openframe-frontend-core/components', async importOriginal => ({
  ...(await importOriginal<object>()),
  AgentMark: () => <svg data-mingo-mark />,
}));
vi.mock('../hooks/use-first-device-enrollment', () => ({ useFirstDeviceEnrollment: () => null }));

it.each([
  [false, 'Start with Mingo', 1],
  [true, 'Go to home', 0],
])('without Mingo %s: "%s"', (noMingo, label, marks) => {
  const onStart = vi.fn();
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<ReadyStep device={null} onStart={onStart} starting={false} noMingo={noMingo} />));
  const button = container.querySelector('button');
  expect(button?.textContent).toBe(label);
  expect(container.querySelectorAll('[data-mingo-mark]')).toHaveLength(marks);
  act(() => button?.click());
  expect(onStart).toHaveBeenCalledOnce();
  act(() => root.unmount());
});
