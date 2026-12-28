/** The time tracker is on every page, so who may search its tickets decides what every page asks (RBAC, CU-17tkuw6b73x). */

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTicketCustomerSelection } from './use-ticket-customer-selection';

const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied),
);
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
  useTicketCustomerSelection({ enabled });
  return null;
}
function asked(enabled?: boolean) {
  const root = createRoot(document.createElement('div'));
  act(() => root.render(<Selection enabled={enabled} />));
  act(() => root.unmount());
  return { tickets: asks.tickets.mock.lastCall?.[0], customers: asks.customers.mock.lastCall?.[0] };
}

beforeEach(() => denied.clear());

describe('useTicketCustomerSelection', () => {
  it('searches tickets and customers for a person with Tickets, and neither while its host is off', () => {
    expect(asked()).toEqual({ tickets: true, customers: true });
    expect(asked(false)).toEqual({ tickets: false, customers: false });
  });

  it('asks for no ticket without View on Tickets; the customer can still be picked', () => {
    denied.add('TICKETS_VIEW');
    expect(asked()).toEqual({ tickets: false, customers: true });
  });
});
