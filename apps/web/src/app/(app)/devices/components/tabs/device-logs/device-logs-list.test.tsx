/**
 * The Device Logs list as a table against a stubbed Relay layer: the columns per surface (a Device column only on a
 * list spanning several devices, another host's name in the Message cell on one device's list), the date in the Time
 * cell, the open row marked while the drawer is open, the open button as the keyboard's way in, the live tail paused
 * once the first row has gone under the pinned strip, and the infinite footer paging.
 */

import { DataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { formatDate, formatLogTime } from '@/lib/format-date';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import type { DeviceLogEntry } from './device-log-entry';
import { DeviceLogsList } from './device-logs-list';

const spies = vi.hoisted(() => ({
  fetchQuery: vi.fn(),
  loadNext: vi.fn(),
  page: { edges: [] as unknown[], hasNext: false },
}));

vi.mock('@flamingo-stack/openframe-frontend-core/hooks', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useToast: () => ({ toast: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => true }));

// The `graphql` tags need the Relay transform, which vitest has no equivalent of; the hooks answer `spies.page`.
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useRelayEnvironment: () => ({}),
  useLazyLoadQuery: () => ({}),
  usePaginationFragment: () => ({
    data: { deviceLogs: { edges: spies.page.edges } },
    loadNext: spies.loadNext,
    hasNext: spies.page.hasNext,
    isLoadingNext: false,
  }),
  readInlineData: (_node: unknown, ref: unknown) => ref,
  fetchQuery: (...args: unknown[]) => {
    spies.fetchQuery(...args);
    return { subscribe: () => ({ unsubscribe: vi.fn() }) };
  },
}));

class ObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ObserverStub as unknown as typeof ResizeObserver;

/** The infinite footer's sentinels being watched right now. */
const observing = new Set<IntersectionObserverStub>();
class IntersectionObserverStub {
  private readonly callback: IntersectionObserverCallback;
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
  }
  observe(): void {
    observing.add(this);
  }
  unobserve(): void {}
  disconnect(): void {
    observing.delete(this);
  }
  intersect(): void {
    this.callback(
      [{ isIntersecting: true } as unknown as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}
globalThis.IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver;
window.matchMedia ??= () =>
  ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList;

const TIMESTAMP = '2026-10-09T12:34:56.789Z';

function logEdge(cursor: string, hostname = 'host-1', count = 1) {
  return {
    cursor,
    node: {
      timestamp: TIMESTAMP,
      agentTimestamp: null,
      level: 'error',
      message: `disk full ${cursor}`,
      machineId: 'm-1',
      hostname,
      count,
    },
  };
}

let container: HTMLDivElement;
let root: Root;
const onSelect = vi.fn<(key: string, entry: DeviceLogEntry) => void>();
const levelFilter = { levels: [], onChange: vi.fn<(levels: string[]) => void>() };

interface ListOptions {
  deviceHostname?: string;
  selectedKey?: string | null;
  refreshMs?: number | null;
}

function List({ deviceHostname, selectedKey = null, refreshMs = null }: ListOptions) {
  return (
    <DataTable.Frame>
      <DataTable.Frame.Toolbar>toolbar</DataTable.Frame.Toolbar>
      <TableLayoutScope>
        <DeviceLogsList
          filter={{}}
          deviceHostname={deviceHostname}
          isPending={false}
          levelFilter={levelFilter}
          refreshMs={refreshMs}
          hasFilters={false}
          onResetFilters={vi.fn()}
          selectedKey={selectedKey}
          onSelect={onSelect}
        />
      </TableLayoutScope>
    </DataTable.Frame>
  );
}

async function render(options: ListOptions = {}) {
  await act(async () => {
    root.render(<List {...options} />);
  });
}

function headers(): string[] {
  // The card header row: its cells' labels, in order.
  return Array.from(container.querySelectorAll('[data-device-logs-top]')).flatMap(top =>
    Array.from(top.previousElementSibling?.querySelectorAll('span') ?? [])
      .map(span => span.textContent?.trim() ?? '')
      .filter(text => text !== ''),
  );
}

function rowWithText(text: string): HTMLElement {
  const cell = Array.from(container.querySelectorAll<HTMLElement>('span, div')).find(
    element => element.textContent === text && element.children.length === 0,
  );
  const row = cell?.closest<HTMLElement>('[data-loading-item]');
  if (!row) throw new Error(`no row for ${text}`);
  return row;
}

function setFlags(grid: boolean) {
  useFeatureFlagsStore.getState().setFlags([{ name: 'data-table-grid', enabled: grid }]);
}

beforeEach(() => {
  vi.useFakeTimers();
  useFeatureFlagsStore.getState().reset();
  setFlags(false);
  spies.fetchQuery.mockReset();
  spies.loadNext.mockReset();
  spies.page = { edges: [logEdge('c-1'), logEdge('c-2', 'other-host', 4)], hasNext: false };
  onSelect.mockReset();
  observing.clear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
});

describe('DeviceLogsList', () => {
  it('draws a Device column on a list spanning several devices, and none on one device', async () => {
    await render();
    expect(headers()).toEqual(['Time', 'Level', 'Device', 'Count', 'Message']);
    expect(container.textContent).toContain('host-1');

    await render({ deviceHostname: 'host-1' });
    expect(headers()).toEqual(['Time', 'Level', 'Count', 'Message']);
    // The device's own host is implied; another one is named in its line's Message cell.
    expect(container.textContent).not.toContain('host-1');
    expect(rowWithText('disk full c-2').textContent).toContain('other-host');
    expect(rowWithText('disk full c-2').textContent).toContain('×4');
    expect(rowWithText('disk full c-1').textContent).not.toContain('×');
  });

  it('puts the date in the Time cell, in place of the day headings', async () => {
    await render({ deviceHostname: 'host-1' });
    const row = rowWithText('disk full c-1');
    expect(row.textContent).toContain(formatLogTime(TIMESTAMP));
    expect(row.textContent).toContain(formatDate(TIMESTAMP));
    expect(container.querySelector('h3')).toBeNull();
  });

  it('puts the date in the Time cell of the grid table too', async () => {
    setFlags(true);
    await render({ deviceHostname: 'host-1' });
    expect(container.querySelector('[data-grid-root]')).not.toBeNull();
    const row = rowWithText('disk full c-1');
    expect(row.textContent).toContain(formatLogTime(TIMESTAMP));
    expect(row.textContent).toContain(formatDate(TIMESTAMP));
  });

  it('opens a line from its row and from its button, and marks the open row until it is cleared', async () => {
    await render({ deviceHostname: 'host-1' });
    await act(async () => {
      rowWithText('disk full c-1').click();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toBe('c-1');
    expect(onSelect.mock.calls[0][1]).toMatchObject({ message: 'disk full c-1', level: 'ERROR', hostname: 'host-1' });

    // The keyboard's way in: a real button per row (a grid or card row is not focusable itself). Its click is its own.
    onSelect.mockClear();
    const buttons = container.querySelectorAll<HTMLButtonElement>('button[aria-label="Open log details"]');
    expect(buttons).toHaveLength(2);
    await act(async () => {
      buttons[1].click();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect.mock.calls[0][0]).toBe('c-2');

    await render({ deviceHostname: 'host-1', selectedKey: 'c-2' });
    expect(rowWithText('disk full c-2').getAttribute('aria-current')).toBe('true');
    expect(rowWithText('disk full c-1').getAttribute('aria-current')).toBeNull();

    await render({ deviceHostname: 'host-1', selectedKey: null });
    expect(container.querySelector('[aria-current]')).toBeNull();
  });

  it('keeps row ids unique when lines share a cursor', async () => {
    spies.page = {
      edges: [logEdge('same'), { ...logEdge('same'), node: { ...logEdge('same').node, message: 'b' } }],
      hasNext: false,
    };
    await render({ deviceHostname: 'host-1' });
    await act(async () => {
      rowWithText('b').click();
    });
    expect(onSelect.mock.calls[0][0]).toBe('same#1');
  });

  it('pauses the live tail once the first row has gone under the pinned header', async () => {
    await render({ deviceHostname: 'host-1', refreshMs: 1_000 });
    const top = container.querySelector<HTMLElement>('[data-device-logs-top]');
    const header = top?.previousElementSibling;
    if (!top || !(header instanceof HTMLElement)) throw new Error('no sentinel under the header');
    // The header pinned at 100..148; the sentinel right under it.
    header.getBoundingClientRect = () => ({ top: 100, bottom: 148, height: 48 }) as DOMRect;
    let sentinelTop = 148;
    top.getBoundingClientRect = () => ({ top: sentinelTop, bottom: sentinelTop, height: 0 }) as DOMRect;
    const scroll = async () => {
      await act(async () => {
        document.dispatchEvent(new Event('scroll'));
        vi.advanceTimersByTime(20);
      });
    };

    await scroll();
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(spies.fetchQuery).toHaveBeenCalledTimes(1);

    // Scrolled: the first row is under the pinned header, though still inside the scroll area.
    sentinelTop = 120;
    await scroll();
    spies.fetchQuery.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(spies.fetchQuery).not.toHaveBeenCalled();

    // Back at the top: the tail resumes.
    sentinelTop = 148;
    await scroll();
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(spies.fetchQuery).toHaveBeenCalledTimes(1);
  });

  it('asks for the older page when the infinite footer comes into view', async () => {
    spies.page = { ...spies.page, hasNext: true };
    await render({ deviceHostname: 'host-1' });
    expect(observing.size).toBeGreaterThan(0);
    await act(async () => {
      for (const observer of observing) observer.intersect();
    });
    expect(spies.loadNext).toHaveBeenCalledTimes(1);
    expect(spies.loadNext.mock.calls[0][0]).toBe(100);
    expect(container.textContent).not.toContain('No older logs in this range');
  });

  it('says so at the end of the range', async () => {
    await render({ deviceHostname: 'host-1' });
    expect(observing.size).toBe(0);
    expect(container.textContent).toContain('No older logs in this range');
  });
});
