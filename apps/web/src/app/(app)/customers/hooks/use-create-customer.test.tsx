// The backend gives a new customer to the limited person who created it (RBAC customer scope, CU-17tkuw6b742): `/me` is
// read again, or the page they land on would say their own customer is not found.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { type CreateCustomerRequest, useCreateCustomer } from './use-create-customer';

const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
const readSessionAgain = vi.hoisted(() => vi.fn());
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', () => ({ invalidateAuthSession: readSessionAgain }));
vi.mock('@/lib/api-client', () => ({
  apiClient: { post: async () => ({ ok: true, status: 200, data: { organizationId: 'new-1' } }) },
}));

it.each<[CustomerLimit, number]>([
  ['limited', 1],
  // The answer may still be "limited".
  ['loading', 1],
  ['every', 0],
])('customers: %s, /me read again: %i', async (limit, times) => {
  customers.limit = limit;
  readSessionAgain.mockClear();
  let create: ReturnType<typeof useCreateCustomer>['createOrganization'] | undefined;
  const see = (hook: ReturnType<typeof useCreateCustomer>) => {
    create = hook.createOrganization;
  };
  function Probe({ onRender }: { onRender: typeof see }) {
    onRender(useCreateCustomer());
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <Probe onRender={see} />
      </QueryClientProvider>,
    ),
  );
  await create?.({ name: 'Acme' } as CreateCustomerRequest);
  expect(readSessionAgain).toHaveBeenCalledTimes(times);
  act(() => root.unmount());
});
