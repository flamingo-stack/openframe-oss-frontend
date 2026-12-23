/**
 * Email Customer in the incident's ⋯ menu: only with its own flag, `incident-groups` and `email-to-ticket` all on.
 * With roles off only for an admin or the owner; with roles on (RBAC) for everyone, disabled with the reason without
 * Manage on Incidents or View on Tickets (its mailboxes). Without any of them there is no item, and nothing is read.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PermissionGate } from '@/app/hooks/use-permission-gate';
import { INCIDENT_CUSTOMER_EMAIL_FLAG, INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { useCustomerEmailMenu } from './use-customer-email-menu';

const fetchCustomerEmailOptions = vi.hoisted(() => vi.fn());
const fetchCustomerEmailDraft = vi.hoisted(() => vi.fn());
const manageGate = vi.hoisted(() => ({
  current: 'allowed' as PermissionGate,
  roles: 'off' as 'on' | 'off',
  ticketsView: true,
}));

vi.mock('../customer-email/customer-email-api', () => ({
  fetchCustomerEmailOptions,
  fetchCustomerEmailDraft,
  sendCustomerEmail: vi.fn(),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionOrAdminGate: () => manageGate.current,
  useRolesGate: () => manageGate.roles,
  usePermissionRequirement: (permission: string) => ({
    met: permission === 'TICKETS_VIEW' ? manageGate.ticketsView : manageGate.current !== 'denied',
    reason: `Needs ${permission}`,
  }),
}));
vi.mock('@flamingo-stack/openframe-frontend-core/hooks', () => ({
  useToast: () => ({ toast: vi.fn() }),
  useCopyToClipboard: () => ({ copy: vi.fn(), copied: false }),
}));
vi.mock('@/app/components/shared/simple-modal', () => ({
  SimpleModal: ({ children, footer }: { children: ReactNode; footer: ReactNode }) => (
    <>
      {children}
      {footer}
    </>
  ),
}));

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

const GROUP = { id: 'SW5zaWdodEdyb3VwOmdyb3VwLTE', organizationId: 'customer-1' };
const MENU_LABEL = 'Email Customer';

function CustomerEmailMenu() {
  const { menuActions, dialog } = useCustomerEmailMenu(GROUP, vi.fn());
  const group = menuActions?.find(entry => entry.items.some(item => item.id === 'customer-email'));
  const item = group?.items.find(entry => entry.id === 'customer-email');
  const unmet = group?.requires?.met === false;
  return (
    <>
      {item && (
        <button
          type="button"
          disabled={unmet}
          title={unmet ? group?.requires?.reason : undefined}
          onClick={item.onClick}
        >
          {item.label}
        </button>
      )}
      {dialog}
    </>
  );
}

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;

function setFlags(flags: Partial<Record<string, boolean>>) {
  const all = { [INCIDENT_CUSTOMER_EMAIL_FLAG]: true, [INCIDENT_GROUPS_FLAG]: true, 'email-to-ticket': true, ...flags };
  useFeatureFlagsStore
    .getState()
    .setFlags(Object.entries(all).map(([name, enabled]) => ({ name, enabled: !!enabled })));
}

async function show() {
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <CustomerEmailMenu />
      </QueryClientProvider>,
    );
  });
}

const menuItem = () => [...container.querySelectorAll('button')].find(button => button.textContent === MENU_LABEL);

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  manageGate.current = 'allowed';
  manageGate.roles = 'off';
  manageGate.ticketsView = true;
  fetchCustomerEmailOptions.mockReturnValue(new Promise(() => undefined));
  fetchCustomerEmailDraft.mockReturnValue(new Promise(() => undefined));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
  useFeatureFlagsStore.setState({ flags: {}, isLoaded: false });
  vi.clearAllMocks();
});

describe('Email Customer menu item', () => {
  it('is offered to an admin with every flag on, and opens the dialog for the incident', async () => {
    setFlags({});
    await show();
    expect(menuItem()).toBeTruthy();
    expect(fetchCustomerEmailOptions).not.toHaveBeenCalled();

    await act(async () => menuItem()?.click());

    expect(fetchCustomerEmailOptions).toHaveBeenCalledWith(GROUP.organizationId);
    expect(fetchCustomerEmailDraft).toHaveBeenCalledWith(GROUP.id);
  });

  it.each([INCIDENT_CUSTOMER_EMAIL_FLAG, INCIDENT_GROUPS_FLAG, 'email-to-ticket'])(
    'is not offered with %s off, and reads nothing',
    async flag => {
      setFlags({ [flag]: false });
      await show();
      expect(menuItem()).toBeUndefined();
      expect(fetchCustomerEmailOptions).not.toHaveBeenCalled();
      expect(fetchCustomerEmailDraft).not.toHaveBeenCalled();
    },
  );

  it('is not offered before the flags have answered', async () => {
    await show();
    expect(menuItem()).toBeUndefined();
  });

  it.each<PermissionGate>(['denied', 'loading'])(
    'is not offered with roles off while the admin gate is %s',
    async gate => {
      setFlags({});
      manageGate.current = gate;
      await show();
      expect(menuItem()).toBeUndefined();
      expect(fetchCustomerEmailOptions).not.toHaveBeenCalled();
    },
  );

  it('is drawn disabled with the reason with roles on and without Manage on Incidents', async () => {
    setFlags({});
    manageGate.roles = 'on';
    manageGate.current = 'denied';
    await show();
    expect(menuItem()?.disabled).toBe(true);
    expect(menuItem()?.title).toBe('Needs INCIDENTS_MANAGE');
  });

  it('is drawn disabled with the reason with roles on and without View on Tickets, whose mailboxes it offers', async () => {
    setFlags({});
    manageGate.roles = 'on';
    manageGate.ticketsView = false;
    await show();
    expect(menuItem()?.disabled).toBe(true);
    expect(menuItem()?.title).toBe('Needs TICKETS_VIEW');
  });

  it('is enabled with roles on for someone with both', async () => {
    setFlags({});
    manageGate.roles = 'on';
    await show();
    expect(menuItem()?.disabled).toBe(false);
  });

  it('closes an open dialog when a flag turns off', async () => {
    setFlags({});
    await show();
    await act(async () => menuItem()?.click());
    expect(container.textContent).toContain('Send');

    await act(async () => setFlags({ [INCIDENT_CUSTOMER_EMAIL_FLAG]: false }));
    expect(container.textContent).not.toContain('Send');
  });
});
