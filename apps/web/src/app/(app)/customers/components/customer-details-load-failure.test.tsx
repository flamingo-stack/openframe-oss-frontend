/**
 * A customer's page whose customer failed to load or is not there (CU-17tkuw6egnj): the error card under "Customer",
 * so the column's header keeps the section as a link back to the list and draws the page's crumb after it. Over the
 * real page view and the real core `PageLayout`, with the reads mocked.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const record = vi.hoisted(() => ({
  current: { organization: null as unknown, isLoading: false, error: null as string | null, missing: false },
}));

/** Every fallback a `useSafeBack` on the page was given: where its Back goes when nothing is behind. */
const safeBack = vi.hoisted(() => ({ fallbacks: [] as string[] }));

function Nothing() {
  return null;
}

// RBAC (CU-17tkuw6b73x): roles off, as before; who may see what is not under test here.
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).rolesOff(),
);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => '/customers/details',
  useSearchParams: () => new URLSearchParams('id=missing'),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({
  useSafeBack: (fallback: string) => {
    safeBack.fallbacks.push(fallback);
    return () => {};
  },
}));
vi.mock('@/app/(app)/mingo/context/use-track-open-view', () => ({ useTrackOpenView: () => undefined }));
vi.mock('@/app/(app)/devices/hooks/use-remote-access-approval-gate', () => ({
  useRemoteAccessApprovalGate: () => 'off',
}));
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useTenantManagementV2Gate: () => 'off',
}));
vi.mock('../hooks/use-customer-details', () => ({
  customerDetailsQueryKeys: { detail: (id: string) => ['organization-detail', id] },
  useCustomerDetails: () => record.current,
}));
vi.mock('../hooks/use-customer-archive', () => ({
  useCustomerArchive: () => ({
    checkCanArchive: async () => true,
    archiveOrganization: async () => {},
    restoreOrganization: async () => {},
  }),
}));
// The tabs and the modals are not drawn in the failed state; their modules read the network.
vi.mock('./details-tabs/customer-tabs', () => ({
  CUSTOM_AI_ASSISTANT_TAB_ID: 'custom-ai-assistant',
  CUSTOMER_GUARDRAILS_TAB_ID: 'customer-ai-guardrails',
  CUSTOMER_DEVICE_GUARDRAILS_TAB_ID: 'customer-device-guardrails',
  CUSTOMER_USERS_TAB_ID: 'users',
  CUSTOMER_GROUPS_TAB_ID: 'user-groups',
  CUSTOMER_MEMORY_TAB_ID: 'memory',
  CUSTOMER_INCIDENT_SETTINGS_TAB_ID: 'incident-settings',
  customerTabView: () => undefined,
  getCustomerTabs: () => [{ id: 'devices' }],
  getCustomerTabComponent: () => null,
}));
vi.mock('./archive-customer-modal', () => ({ ArchiveCustomerModal: Nothing }));
vi.mock('./restore-customer-modal', () => ({ RestoreCustomerModal: Nothing }));

import { CustomerDetailsView } from './customer-details-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  safeBack.fallbacks = [];
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(view: ReactNode) {
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <InColumn>{view}</InColumn>
      </QueryClientProvider>,
    ),
  );
}

describe("a customer's page that failed to load (CU-17tkuw6egnj)", () => {
  it('the error under "Customer": the header keeps the section and its crumb, Back to the customers', () => {
    record.current = { organization: null, isLoading: false, error: 'Customer not found', missing: false };
    render(<CustomerDetailsView id="missing" />);
    expect(readCrumbs(container)).toEqual({ title: 'Customer', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Error loading customer: Customer not found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([routes.customers.list()]));
  });

  it('a customer out of a limited person\'s reach: "Customer not found", not the refusal (CU-17tkuw6b742)', () => {
    record.current = { organization: null, isLoading: false, error: 'Access denied', missing: true };
    render(<CustomerDetailsView id="missing" />);
    expect(container.textContent).toContain('Customer not found');
    expect(container.textContent).not.toContain('Access denied');
  });

  it('no customer to read: "Customer not found" under "Customer"', () => {
    record.current = { organization: null, isLoading: false, error: null, missing: false };
    render(<CustomerDetailsView id="" />);
    expect(readCrumbs(container)).toEqual({ title: 'Customer', titleLoading: false, parents: [] });
    expect(container.textContent).toContain('Customer not found');
    expect(new Set(safeBack.fallbacks)).toEqual(new Set([routes.customers.list()]));
  });
});
