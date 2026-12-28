/** The time tracker is on every page, so who may search its tickets decides what every page asks (RBAC, CU-17tkuw6b73x). */

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTicketCustomerSelection } from './use-ticket-customer-selection';

const denied = vi.hoisted(() => new Set<string>());
const me = vi.hoisted(() => ({ known: true }));
vi.mock('@/app/hooks/use-permission-gate', async () => {
  const gates = (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied);
  return {
    ...gates,
    usePermissionGate: (permission: never) => (me.known ? gates.usePermissionGate(permission) : 'loading'),
  };
});
const asks = vi.hoisted(() => ({ tickets: vi.fn(), customers: vi.fn() }));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useTicketSearchOptions: (_search: string, _customer: string | undefined, enabled: boolean) => {
    asks.tickets(enabled);
    return { options: [], isLoading: false };
  },
  useOrganizationOptions: (_search: string, enabled: boolean) => {
    asks.customers(enabled);
    return { options: [], isLoading: false };
  },
}));

function Selection({ enabled }: { enabled?: boolean }) {
  return useTicketCustomerSelection({ enabled }).ticketsLoading ? 'waits' : 'ready';
}
function asked(enabled?: boolean) {
  const container = document.createElement('div');
  const root = createRoot(container);
  act(() => root.render(<Selection enabled={enabled} />));
  const list = container.textContent;
  act(() => root.unmount());
  return { tickets: asks.tickets.mock.lastCall?.[0], customers: asks.customers.mock.lastCall?.[0], list };
}

beforeEach(() => {
  denied.clear();
  me.known = true;
});

describe('useTicketCustomerSelection', () => {
  it('searches tickets and customers for a person with Tickets, and neither while its host is off', () => {
    expect(asked()).toEqual({ tickets: true, customers: true, list: 'ready' });
    expect(asked(false)).toEqual({ tickets: false, customers: false, list: 'ready' });
  });

  it('asks for no ticket without View on Tickets; the customer can still be picked', () => {
    denied.add('TICKETS_VIEW');
    expect(asked()).toEqual({ tickets: false, customers: true, list: 'ready' });
  });

  it('waits for the answer, not on an empty list, before it knows who this is', () => {
    me.known = false;
    expect(asked()).toEqual({ tickets: false, customers: true, list: 'waits' });
    expect(asked(false)).toEqual({ tickets: false, customers: false, list: 'ready' });
  });
});
