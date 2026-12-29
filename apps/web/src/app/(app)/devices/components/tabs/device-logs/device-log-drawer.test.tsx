/**
 * The Log Details drawer hands focus back to what opened it: the keyboard user who opened it from a row's "Open log
 * details" button lands back on that button, not on <body>. The library's drawer does it, so the test renders the real
 * one.
 */

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Instant } from '@/lib/graphql-scalars';
import { DeviceLogDrawer } from './device-log-drawer';
import type { DeviceLogEntry } from './device-log-entry';

// The `graphql` tags imported through the shared barrel need the Relay transform, which vitest has no equivalent of.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: vi.fn() }));
vi.mock('@/app/components/shared/log-drawer-device-card', () => ({ logDrawerDeviceCard: () => undefined }));

// The drawer asks for its mobile breakpoint; jsdom has no matchMedia.
window.matchMedia ??= ((query: string) =>
  ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const ENTRY: DeviceLogEntry = {
  timestamp: '2026-12-17T15:18:20Z' as Instant,
  agentTimestamp: null,
  level: 'INFO',
  message: 'a line',
  machineId: null,
  hostname: null,
  count: null,
};

function List({ hasRow = true }: { hasRow?: boolean }) {
  const [entry, setEntry] = useState<DeviceLogEntry | null>(null);
  return (
    <>
      {hasRow && (
        <button type="button" onClick={() => setEntry(ENTRY)}>
          Open log details
        </button>
      )}
      <DeviceLogDrawer entry={entry} onClose={() => setEntry(null)} />
    </>
  );
}

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<List />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const drawer = () => document.querySelector('[role="dialog"]');

function openFromRow() {
  const row = container.querySelector('button');
  row?.focus();
  act(() => row?.click());
  expect(drawer()?.contains(document.activeElement)).toBe(true);
  return row;
}

/** The drawer gives the focus back in a timeout after it is gone. */
async function pressEscape() {
  await act(async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
  });
  expect(drawer()).toBeNull();
}

describe('DeviceLogDrawer focus', () => {
  it('returns focus to the button that opened it once it closes', async () => {
    const row = openFromRow();
    await pressEscape();
    expect(document.activeElement).toBe(row);
  });

  it('leaves focus alone when the opener is gone', async () => {
    openFromRow();
    act(() => root.render(<List hasRow={false} />));
    await pressEscape();
    expect(document.activeElement).toBe(document.body);
  });
});
