/**
 * The Trash: devices waiting to be deleted and read-only records of deleted ones. Its Status filter offers those two
 * (the Devices list offers neither). Opened from a customer's Devices tab it holds that customer's devices only, and
 * leads back there. That came with Tenant Management Phase 2, so without `tenant-management-v2` it reads no customer;
 * while the flags are out it draws as the customer's and holds its rows.
 *
 * Its header breadcrumbs (CU-17tkuw6e71m): a customer's Trash reads "Customers / <customer> / Trash" (a bar while the
 * name loads, no level when it cannot be read); every customer's reads "Devices / Trash" and reads no customer.
 */

import { TRASH_STATUSES } from '@flamingo-stack/openframe-frontend-core/components/features';
import { type ColumnCrumbs, useColumnCrumbs } from '@flamingo-stack/openframe-frontend-core/components/navigation';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stepsBackToCrumb } from '@/app/components/manhattan-shell/crumb-click';
import { sectionOf } from '@/app/components/manhattan-shell/page-crumbs';
import type { DevicesPanelProps } from '@/app/components/shared';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { routes } from '@/lib/routes';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const env = vi.hoisted(() => ({
  searchParams: new URLSearchParams(),
  panel: null as DevicesPanelProps | null,
  /** Whether the panel draws as its loading state: it fetches nothing and shows no rows. */
  loading: false,
  back: [] as string[],
  /** The table flag's answer, apart from the other flags' (the store answers all of them at once). */
  tableGate: null as FeatureFlagGate | null,
  /** The ids the customer's read was asked for (null: asked for nothing). */
  customerReads: [] as (string | null | undefined)[],
  customer: {
    organization: null as { name: string } | null,
    isLoading: false,
    isOffline: false,
    error: null as string | null,
  },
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
vi.mock('@/app/(app)/customers/hooks/use-customer-details', () => ({
  // As the real one: no id, no read (idle, nothing to name).
  useCustomerDetails: (id?: string | null) => {
    env.customerReads.push(id);
    return id ? env.customer : { organization: null, isLoading: false, error: null };
  },
}));
vi.mock('@/app/components/shared', async importOriginal => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  const { useHandColumnBack } = await import('@flamingo-stack/openframe-frontend-core/components/navigation');
  return {
    ...(await importOriginal<object>()),
    DevicesPanel: (props: DevicesPanelProps) => {
      env.panel = props;
      env.loading = useLoadingScope();
      // Hands its Back and title to the column's header, as the real panel's `PageLayout` does.
      useHandColumnBack(props.backButton, { title: props.title });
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
    env.customerReads = [];
    env.customer = { organization: { name: 'Acme Corp' }, isLoading: false, isOffline: false, error: null };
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

/** What the page hands its column's header beyond the levels: the first crumb it names instead of its module. */
const header: { crumbs: ColumnCrumbs | null } = { crumbs: null };
function SectionProbe() {
  const crumbs = useColumnCrumbs();
  useEffect(() => {
    header.crumbs = crumbs;
  });
  return null;
}

describe("the devices Trash's header breadcrumbs (CU-17tkuw6e71m)", () => {
  const CUSTOMERS = { label: 'Customers', href: routes.customers.list() };
  const CUSTOMER_DEVICES = routes.customers.details('org-1');

  beforeEach(() => {
    env.back = [];
    env.tableGate = null;
    env.customerReads = [];
    env.customer = { organization: { name: 'Acme Corp' }, isLoading: false, isOffline: false, error: null };
    header.crumbs = null;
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

  function renderInColumn(search: string) {
    env.searchParams = new URLSearchParams(search);
    act(() =>
      root.render(
        <InColumn>
          <SectionProbe />
          <DevicesTrash />
        </InColumn>,
      ),
    );
  }

  it("starts a customer's Trash at Customers, as the header draws the customers list, then the customer", () => {
    renderInColumn('?organizationId=org-1');
    expect(header.crumbs?.section).toEqual(CUSTOMERS);
    expect(header.crumbs?.section).toEqual(sectionOf(routes.customers.list()));
    expect(readCrumbs(container)).toEqual({
      title: 'Trash',
      titleLoading: false,
      parents: [{ label: 'Acme Corp', href: CUSTOMER_DEVICES }],
    });
    expect(env.customerReads.at(-1)).toBe('org-1');
  });

  it("goes back to the customer's device list the Trash was opened from, its search and filters with it", () => {
    renderInColumn('?organizationId=org-1');
    const customer = readCrumbs(container)?.parents[0]?.href ?? '';
    const base = 'https://tenant.example/';
    const stepsFrom = (page: string) => {
      const entries = [page, '/devices/trash/?organizationId=org-1'].map(entry => ({ url: new URL(entry, base).href }));
      return stepsBackToCrumb(customer, entries, 1, base);
    };
    // Opened from the customers list the page has no `tab`; once a tab is clicked it has one.
    expect(stepsFrom('/customers/details/?id=org-1&devicesSearch=hp')).toBe(1);
    expect(stepsFrom('/customers/details/?id=org-1&tab=devices&devicesSearch=hp')).toBe(1);
    // Opened from elsewhere, the crumb opens the customer's page.
    expect(stepsFrom('/devices/?search=hp')).toBeNull();
  });

  it('draws a bar for the customer while its name loads', () => {
    env.customer = { organization: null, isLoading: true, isOffline: false, error: null };
    renderInColumn('?organizationId=org-1');
    expect(header.crumbs?.section).toEqual(CUSTOMERS);
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: CUSTOMER_DEVICES, loading: true }]);
  });

  it('keeps the bar while the read waits offline: unanswered is not failed', () => {
    env.customer = { organization: null, isLoading: false, isOffline: true, error: null };
    renderInColumn('?organizationId=org-1');
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: CUSTOMER_DEVICES, loading: true }]);
  });

  it('leaves the customer out when its name cannot be read, and still starts at Customers', () => {
    env.customer = { organization: null, isLoading: false, isOffline: false, error: 'Customer not found' };
    renderInColumn('?organizationId=org-1');
    expect(header.crumbs?.section).toEqual(CUSTOMERS);
    expect(readCrumbs(container)).toEqual({ title: 'Trash', titleLoading: false, parents: [] });
  });

  it('draws a bar and reads nothing while the flags are out', () => {
    useFeatureFlagsStore.getState().reset();
    renderInColumn('?organizationId=org-1');
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: CUSTOMER_DEVICES, loading: true }]);
    expect(env.customerReads.every(id => id === null)).toBe(true);
  });

  it("keeps every customer's Trash under Devices, and reads no customer", () => {
    renderInColumn('');
    expect(header.crumbs?.section).toBeUndefined();
    expect(readCrumbs(container)).toEqual({ title: 'Trash', titleLoading: false, parents: [] });
    expect(env.customerReads).toEqual([]);
  });

  it('keeps the Trash under Devices with tenant-management-v2 off, whatever the address says', () => {
    flags(false);
    renderInColumn('?organizationId=org-1');
    expect(header.crumbs?.section).toBeUndefined();
    expect(readCrumbs(container)?.parents).toEqual([]);
    expect(env.customerReads).toEqual([]);
  });
});
