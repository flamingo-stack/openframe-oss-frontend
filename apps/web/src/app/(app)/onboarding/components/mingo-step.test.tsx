/**
 * What a "Meet Mingo" chip hands the launcher: one that starts a playbook sends the words tapped with the playbook beside
 * them, never its instructions; a plain chip sends its prompt.
 */

import type { QuickActionChip } from '@flamingo-stack/openframe-frontend-core/components/chat';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useMingoLauncherStore } from '@/app/(app)/mingo/stores/mingo-launcher-store';

const QUICK_ACTIONS = [
  { id: 'scan', label: 'Disk scan', prompt: 'Read every disk and report it.', playbook: '/devices disk-scan' },
  { id: 'offline', label: 'Offline devices', prompt: 'Which devices went offline today?' },
  { id: 'hello', label: 'Say hello' },
];

vi.mock('@flamingo-stack/openframe-frontend-core/components/chat', async importOriginal => ({
  ...(await importOriginal<object>()),
  useEmptyStateConfig: () => ({ config: { icon: null, quickActions: QUICK_ACTIONS }, loaded: true }),
  // The wall repeats its chips to fill a row; here each is drawn once.
  QuickActionWall: ({ chips }: { chips: QuickActionChip[] }) =>
    chips.map(chip => (
      <button key={chip.id} type="button" onClick={() => chip.onSelect?.()}>
        {chip.label}
      </button>
    )),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', () => ({ Video: () => null }));

import { MingoStep } from './mingo-step';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  useMingoLauncherStore.setState({ dockRequest: null });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<MingoStep />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it.each([
  ['Disk scan', { kind: 'prompt', prompt: 'Disk scan', playbook: { ref: '/devices disk-scan', start: 'chip' } }],
  ['Offline devices', { kind: 'prompt', prompt: 'Which devices went offline today?' }],
  ['Say hello', { kind: 'prompt', prompt: 'Say hello' }],
])('%s', (label, request) => {
  const chip = [...container.querySelectorAll('button')].find(button => button.textContent === label);
  act(() => chip?.click());
  expect(useMingoLauncherStore.getState().dockRequest).toEqual(request);
});
