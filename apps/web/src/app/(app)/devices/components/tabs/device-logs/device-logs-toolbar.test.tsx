/**
 * The bar above a device-log list with its filter modal, over the real URL params: a chip per filter in effect and the
 * count on the filter button; a chip taken back, the clear button, Apply and Reset each one URL write; the modal's
 * picks its own until Apply; "now" moved only by a new time range.
 */

import { DataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type NavigationImpl, registerNavigation } from '@flamingo-stack/openframe-frontend-core/embed-shims';
import { useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import {
  notFound,
  permanentRedirect,
  redirect,
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from 'next/navigation';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDate } from '@/lib/format-date';
import {
  DEVICE_LOG_PARAM_SCHEMA,
  DEVICE_LOG_SEARCH_DEBOUNCE_MS,
  type DeviceLogFilters,
  useDeviceLogFilters,
} from '../../../hooks/use-device-log-filters';
import { DeviceLogsToolbar } from './device-logs-toolbar';

/** The router, as far as the bar moves its own URL: a `replace` lands at once, and its readers hear of it. */
const env = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const writes: string[] = [];
  const go = (url: string) => {
    window.history.replaceState(null, '', url);
    for (const listener of listeners) listener();
  };
  return {
    writes,
    go,
    router: {
      push: go,
      replace: (url: string) => {
        writes.push(url);
        go(url);
      },
      back: () => undefined,
      prefetch: () => undefined,
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react');
  return {
    useRouter: () => env.router,
    usePathname: () => {
      const read = () => window.location.pathname;
      return useSyncExternalStore(env.subscribe, read, read);
    },
    useSearchParams: () => {
      const read = () => window.location.search;
      const search = useSyncExternalStore(env.subscribe, read, read);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
    useParams: () => ({}),
    redirect: vi.fn(),
    permanentRedirect: vi.fn(),
    notFound: vi.fn(),
  };
});
// The core lib reads the router through its embed shims, which the app registers at boot.
registerNavigation({
  useRouter,
  usePathname,
  useSearchParams,
  useParams,
  redirect,
  permanentRedirect,
  notFound,
} as NavigationImpl);

// The modal's device picker (Troubleshooting's) declares its query on import; a device's own list never sends it.
vi.mock('react-relay', () => ({ graphql: () => ({}) }));

class ObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
globalThis.ResizeObserver ??= ObserverStub as unknown as typeof ResizeObserver;
window.matchMedia ??= () =>
  ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList;

let container: HTMLDivElement;
let root: Root;
/** The page's filters, as the last render read them. */
const drawn = vi.fn<(filters: DeviceLogFilters) => void>();
const current = () => {
  const last = drawn.mock.lastCall;
  if (!last) throw new Error('nothing drawn yet');
  return last[0];
};

function Bar({ disabled }: { disabled?: boolean }) {
  const filters = useDeviceLogFilters(useApiParams(DEVICE_LOG_PARAM_SCHEMA));
  drawn(filters);
  return (
    <DataTable.Frame>
      <DeviceLogsToolbar
        filters={filters}
        onApply={picks => filters.applyPicks(picks)}
        onResetFilters={filters.resetFilters}
        disabled={disabled}
      />
    </DataTable.Frame>
  );
}

async function show(query = '', disabled = false) {
  env.go(`/devices/details?${query}`);
  await act(async () => root.render(<Bar disabled={disabled} />));
}

const wait = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });
const param = (name: string) => new URLSearchParams(window.location.search).getAll(name);
const button = (name: string, within: ParentNode = document) =>
  Array.from(within.querySelectorAll('button')).find(
    item => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === name,
  );
const press = (name: string) =>
  act(async () => {
    const target = button(name);
    if (!target) throw new Error(`no button ${name}`);
    target.click();
  });
const searchBox = () => {
  const box = container.querySelector<HTMLInputElement>('input[aria-label="Search device logs"]');
  if (!box) throw new Error('no search box');
  return box;
};
const type = (value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(searchBox(), value);
    searchBox().dispatchEvent(new Event('input', { bubbles: true }));
  });
/** The chips on screen (the lib measures a copy of them in an `aria-hidden` layer). */
const chips = () =>
  Array.from(container.querySelectorAll('button[aria-label^="Remove "]')).filter(
    remove => !remove.closest('[aria-hidden="true"]'),
  );
const chipNames = () => chips().map(remove => remove.parentElement?.textContent?.trim());
const removeChip = (name: string) =>
  act(async () => (chips()[chipNames().indexOf(name)] as HTMLElement | undefined)?.click());
const modal = () => document.querySelector('[role="dialog"]');
/** A choice in an open list of the modal. */
const choose = async (field: string, option: string) => {
  const group = Array.from(document.querySelectorAll('[role="dialog"] [role="group"]')).find(
    item => document.getElementById(item.getAttribute('aria-labelledby') ?? '')?.textContent === field,
  );
  const input = group?.querySelector('input');
  await act(async () => {
    input?.focus();
    input?.click();
  });
  const row = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    item => item.textContent?.trim() === option,
  );
  if (!row) throw new Error(`no option ${option} in ${field}`);
  await act(async () => row.click());
};

const pressEscape = async () => {
  await act(async () => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });
  await wait(1_000);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-10T12:00:00'));
  env.writes.length = 0;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('DeviceLogsToolbar', () => {
  it('shows no chip and no count at the defaults, all four levels ticked included', async () => {
    await show('logLevels=DEBUG&logLevels=INFO&logLevels=WARN&logLevels=ERROR&logRange=custom');
    expect(chipNames()).toEqual([]);
    expect(button('Open filters')).toBeDefined();
    expect(current().filter.levels).toBeUndefined();
    // A custom range with no days is the default one.
    expect(current().timeWindow.text).toBe('Logs from the last 24 hours');
  });

  it("leaves a link's days out of the server's markup, which does not know the reader's locale", async () => {
    const query = 'logRange=custom&logFrom=2026-12-01&logTo=2026-12-02';
    env.go(`/devices/details?${query}`);
    expect(renderToString(<Bar />)).toContain('Custom range');
    expect(current().timeWindow.text).toBe('Logs from a custom range');

    await show(query);
    expect(chipNames()).toEqual([`${formatDate(new Date(2026, 11, 1))} – ${formatDate(new Date(2026, 11, 2))}`]);
  });

  it('shows a chip per level and one for the range, and counts the groups', async () => {
    await show('logLevels=WARN&logLevels=ERROR&logRange=7d');
    expect(chipNames()).toEqual(['Last 7 days', 'WARN', 'ERROR']);
    expect(button('Open filters (2 applied)')).toBeDefined();
  });

  it('takes one filter back per chip, one write each', async () => {
    await show('logLevels=WARN&logLevels=ERROR&logRange=custom&logFrom=2026-12-01&logTo=2026-12-02&logSearch=disk');
    await removeChip('WARN');
    expect(env.writes).toHaveLength(1);
    expect(param('logLevels')).toEqual(['ERROR']);

    await removeChip(`${formatDate(new Date(2026, 11, 1))} – ${formatDate(new Date(2026, 11, 2))}`);
    expect(env.writes).toHaveLength(2);
    expect([param('logRange'), param('logFrom'), param('logTo')]).toEqual([[], [], []]);
    expect(param('logLevels')).toEqual(['ERROR']);
    expect(param('logSearch')).toEqual(['disk']);
  });

  it('clears the chips and the search text in one write, and leaves the box ready to type in', async () => {
    await show('logLevels=WARN&logRange=7d&logSearch=disk');
    await press('Clear all');
    await wait(DEVICE_LOG_SEARCH_DEBOUNCE_MS);
    expect(env.writes).toHaveLength(1);
    expect(window.location.search).toBe('');
    expect(searchBox().value).toBe('');
    expect(document.activeElement).toBe(searchBox());
  });

  it('says under the box why the text is not searched for, and ties it to the box', async () => {
    await show();
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(searchBox().getAttribute('aria-invalid')).toBe('false');
    expect(searchBox().hasAttribute('aria-describedby')).toBe(false);
    await type('one two three four five six');
    await wait(DEVICE_LOG_SEARCH_DEBOUNCE_MS);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(current().searchError);
    expect(current().searchError).toBeTruthy();
    expect(searchBox().getAttribute('aria-invalid')).toBe('true');
    expect(searchBox().getAttribute('aria-describedby')).toBe(container.querySelector('[role="alert"]')?.id);
  });

  it('is locked while the device is read', async () => {
    await show('logLevels=WARN', true);
    expect(searchBox().disabled).toBe(true);
    expect(chips()).toHaveLength(0);
    expect(container.textContent).toContain('WARN');
    expect(button('Open filters (1 applied)')?.disabled).toBe(true);
    expect(button('Clear all')).toBeUndefined();
  });
});

describe('the filter modal', () => {
  it('opens with the filters in effect, keeps the picks to itself, and applies them in one write', async () => {
    await show('logLevels=WARN&logSearch=disk');
    await press('Open filters (1 applied)');
    expect(modal()?.textContent).toContain('Filter Logs');
    expect(modal()?.textContent).toContain('WARN');
    expect(modal()?.textContent).toContain('Last 24 hours');
    // A device's own list has no customers and no devices to pick.
    expect(modal()?.textContent).not.toContain('Customer');
    expect(modal()?.textContent).not.toContain('Device');

    await choose('Level', 'ERROR');
    expect(env.writes).toHaveLength(0);
    await press('Apply Filters');
    expect(env.writes).toHaveLength(1);
    expect(param('logLevels')).toEqual(['WARN', 'ERROR']);
    expect(param('logSearch')).toEqual(['disk']);
    await wait(1_000);
    expect(modal()).toBeNull();
  });

  it('applies all four levels as none', async () => {
    await show('logLevels=DEBUG&logLevels=INFO&logLevels=WARN');
    await press('Open filters (1 applied)');
    await choose('Level', 'ERROR');
    // Still ticked while the modal is open: nothing the user ticked goes away under the pointer.
    expect(modal()?.textContent).toContain('DEBUG');
    await press('Apply Filters');
    expect(param('logLevels')).toEqual([]);
    expect(chipNames()).toEqual([]);
  });

  it('drops the picks when it is closed without Apply, and opens again with what is in effect', async () => {
    await show('logLevels=WARN');
    await press('Open filters (1 applied)');
    await choose('Level', 'ERROR');
    // The first Escape is the open list's, the second the modal's.
    expect(document.querySelector('[role="option"]')).not.toBeNull();
    await pressEscape();
    expect(document.querySelector('[role="option"]')).toBeNull();
    expect(modal()).not.toBeNull();
    await pressEscape();
    expect(modal()).toBeNull();
    expect(env.writes).toHaveLength(0);

    await press('Open filters (1 applied)');
    expect(modal()?.textContent).toContain('WARN');
    expect(modal()?.textContent).not.toContain('ERROR');
  });

  it('resets every filter in one write and keeps the search text', async () => {
    await show('logLevels=WARN&logRange=7d&logSearch=disk');
    await press('Open filters (2 applied)');
    await press('Reset Filters');
    await wait(1_000);
    expect(env.writes).toHaveLength(1);
    expect(window.location.search).toBe('?logSearch=disk');
    expect(modal()).toBeNull();
  });

  it('counts the window from the moment a new range is applied, and leaves it alone otherwise', async () => {
    await show();
    const opened = current().anchor;
    await wait(60_000);
    await act(async () => current().applyPicks({ levels: ['ERROR'], range: '24h', customRange: undefined }));
    expect(current().anchor).toBe(opened);
    await act(async () => current().applyPicks({ levels: ['ERROR'], range: '7d', customRange: undefined }));
    expect(current().anchor).toBe(opened + 60_000);
  });

  it('writes a custom range with no days as the default', async () => {
    await show('logRange=7d');
    await act(async () => current().applyPicks({ levels: [], range: 'custom', customRange: undefined }));
    expect(window.location.search).toBe('');
    expect(current().range).toBe('24h');
  });
});
