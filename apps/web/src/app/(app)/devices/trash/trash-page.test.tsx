/**
 * The Trash: devices waiting to be deleted and read-only records of deleted ones. Its Status filter offers those two
 * (the Devices list offers neither). Opened from a customer's Devices tab it holds that customer's devices only, and
 * leads back there. That came with Tenant Management Phase 2, so without `tenant-management-v2` it reads no customer;
 * while the flags are out it draws as the customer's and holds its rows.
 */

import { TRASH_STATUSES } from '@flamingo-stack/openframe-frontend-core/components/features';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DevicesPanelProps } from '@/app/components/shared';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  panel: null as DevicesPanelProps | null,
  /** Whether the panel draws as its loading state: it fetches nothing and shows no rows. */
  loading: false,
  back: [] as string[],
  /** The table flag's answer, apart from the other flags' (the store answers all of them at once). */
  tableGate: null as FeatureFlagGate | null,
}));

// The shared barrel reaches modules with Relay tags, which need the Babel transform vitest does not run.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => env.searchParams }));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    env.back.push(fallback);
    return () => undefined;
  },
}));
vi.mock('@/app/hooks/use-table-layout', async importOriginal => {
  const actual = await importOriginal<Record<string, unknown> & { useTableGridGate: () => FeatureFlagGate }>();
  return {
    ...actual,
    useTableGridGate: () => {
      const gate = actual.useTableGridGate();
      return env.tableGate ?? gate;
    },
  };
});
vi.mock('@/app/components/shared', async importOriginal => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  return {
    ...(await importOriginal<object>()),
    DevicesPanel: (props: DevicesPanelProps) => {
      env.panel = props;
      env.loading = useLoadingScope();
      return null;
    },
  };
});

import DevicesTrash from './page';

let container: HTMLDivElement;
let root: Root;

function render(search: string) {
  env.searchParams = new URLSearchParams(search);
  act(() => root.render(<DevicesTrash />));
  return env.panel as DevicesPanelProps;
}

const flags = (v2: boolean) =>
  useFeatureFlagsStore.getState().setFlags([
    { name: 'tenant-management', enabled: true },
    { name: 'tenant-management-v2', enabled: v2 },
  ]);

describe('the devices Trash', () => {
  beforeEach(() => {
    env.panel = null;
    env.loading = false;
    env.back = [];
    env.tableGate = null;
    useFeatureFlagsStore.getState().reset();
    flags(true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('is titled Trash and offers Pending deletion and Deleted in its Status filter', () => {
    const panel = render('');
    expect(panel.title).toBe('Trash');
    expect(panel.subtitle).toBe('Devices waiting to be deleted, and read-only records of deleted devices.');
    expect(panel.statusOptions).toEqual(['PENDING_DELETION', 'DELETED']);
    expect(panel.statusOptions).toBe(TRASH_STATUSES);
    expect(panel.showAddDevice).toBe(false);
  });

  it("holds every customer's devices and goes back to Devices", () => {
    const panel = render('');
    expect(panel.lockedFilters).toBeUndefined();
    expect(panel.hideColumns).toBeUndefined();
    expect(panel.hideFilters).toBeUndefined();
    expect(panel.backButton?.label).toBe('Back to Devices');
    expect(env.back.at(-1)).toBe('/devices');
  });

  it("holds one customer's when opened from its Devices tab, and goes back there", () => {
    const panel = render('?organizationId=org-1');
    expect(panel.lockedFilters).toEqual({ organizationIds: ['org-1'] });
    expect(panel.hideColumns).toEqual(['organization']);
    expect(panel.hideFilters).toEqual(['organization']);
    expect(panel.statusOptions).toEqual(['PENDING_DELETION', 'DELETED']);
    expect(panel.backButton?.label).toBe('Back to Customer');
    expect(env.back.at(-1)).toBe('/customers/details?id=org-1&tab=devices');
    expect(env.loading).toBe(false);
  });

  it("holds every customer's with tenant-management-v2 off, whatever the address says", () => {
    flags(false);
    const panel = render('?organizationId=org-1');
    expect(panel.lockedFilters).toBeUndefined();
    expect(panel.hideColumns).toBeUndefined();
    expect(panel.hideFilters).toBeUndefined();
    expect(panel.backButton?.label).toBe('Back to Devices');
    expect(env.back.at(-1)).toBe('/devices');
  });

  it("draws one customer's while the flags are out, and holds its rows", () => {
    useFeatureFlagsStore.getState().reset();
    const panel = render('?organizationId=org-1');
    expect(env.loading).toBe(true);
    expect(panel.lockedFilters).toEqual({ organizationIds: ['org-1'] });
    expect(panel.hideColumns).toEqual(['organization']);
    expect(panel.backButton?.label).toBe('Back to Customer');
  });

  it("holds one customer's rows until tenant-management-v2 answers, whatever the table flag says", () => {
    useFeatureFlagsStore.getState().reset();
    env.tableGate = 'off';
    render('?organizationId=org-1');
    expect(env.loading).toBe(true);
  });

  it("holds nothing on every customer's Trash once the table flag has answered", () => {
    useFeatureFlagsStore.getState().reset();
    env.tableGate = 'off';
    render('');
    expect(env.loading).toBe(false);
  });
});
