/**
 * The Log Details drawer hands focus back to what opened it. The lib's drawer is a non-modal Radix dialog with no
 * Trigger, so on close Radix has nothing to return focus to and it falls to <body>; the keyboard user who opened it
 * from a row's "Open log details" button lands back on that button. The drawer here is a stand-in that, like Radix,
 * moves focus to its Close button in an effect when it opens.
 */

import { act, type ReactNode, useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Instant } from '@/lib/graphql-scalars';
import { DeviceLogDrawer } from './device-log-drawer';
import type { DeviceLogEntry } from './device-log-entry';

function FakeLogDrawer({ isOpen, children }: { isOpen: boolean; children?: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (isOpen) closeRef.current?.focus();
  }, [isOpen]);
  if (!isOpen) return null;
  return (
    <div role="dialog">
      <button ref={closeRef} type="button">
        Close
      </button>
      {children}
    </div>
  );
}

// The `graphql` tags imported through the shared barrel need the Relay transform, which vitest has no equivalent of.
vi.mock('react-relay', () => ({ graphql: () => ({}), readInlineData: vi.fn() }));
vi.mock('@flamingo-stack/openframe-frontend-core/components/features', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  LogDrawer: FakeLogDrawer,
}));
vi.mock('@/app/components/shared/log-drawer-device-card', () => ({ logDrawerDeviceCard: () => undefined }));
vi.mock('@/app/hooks/use-copy-to-clipboard', () => ({ useCopyToClipboard: () => ({ copy: vi.fn(), copied: false }) }));

const ENTRY: DeviceLogEntry = {
  timestamp: '2026-12-17T15:18:20Z' as Instant,
  agentTimestamp: null,
  level: 'INFO',
  message: 'a line',
  machineId: null,
  hostname: null,
  count: null,
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(entry: DeviceLogEntry | null) {
  act(() => {
    root.render(
      <>
        <button type="button">Open log details</button>
        <DeviceLogDrawer entry={entry} onClose={vi.fn()} />
      </>,
    );
  });
}

describe('DeviceLogDrawer focus', () => {
  it('returns focus to the button that opened it once it closes', () => {
    render(null);
    const opener = container.querySelector('button');
    opener?.focus();

    render(ENTRY);
    expect(document.activeElement?.textContent).toBe('Close');

    render(null);
    expect(document.activeElement).toBe(opener);
  });

  it('leaves focus alone when the opener is gone', () => {
    render(null);
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();

    render(ENTRY);
    outside.remove();
    render(null);
    expect(document.activeElement).toBe(document.body);
  });
});
