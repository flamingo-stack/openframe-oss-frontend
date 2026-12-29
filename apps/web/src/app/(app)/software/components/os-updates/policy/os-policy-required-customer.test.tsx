'use no memo';

/**
 * A person limited to some customers saves a policy of their customers only (RBAC customer scope, CU-17tkuw6b742): one
 * with no customer is for every customer, and the backend refuses it. Over the real form and its real customers field.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { storedPolicy } from './os-policy-fixture';
import { OsPolicyForm } from './os-policy-form';
import { toFormValues } from './os-policy-stored-fields';

const save = vi.hoisted(() => vi.fn());
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
// vitest runs without the Relay transform: the graphql tags must not run.
vi.mock('react-relay', () => ({ graphql: () => null, readInlineData: (_fragment: unknown, ref: unknown) => ref }));
vi.mock('./use-save-os-policy', () => ({
  useSaveOsPolicy: () => ({ save, saving: false, leaving: false, conflict: null }),
}));
vi.mock('./use-delete-os-policy', () => ({
  useDeleteOsPolicy: () => ({ remove: vi.fn(), deleting: false, leaving: false }),
}));
vi.mock('@/app/(app)/monitoring/profiles/profile-ticket-fields', () => ({ ProfileTicketFields: () => null }));
vi.mock('./os-policy-device-picker', () => ({ OsPolicyDevicePicker: () => null }));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: [{ value: 'org-1', label: 'Acme' }], isLoading: false }),
}));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => vi.fn() }));

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const REQUIRED = 'Pick at least one of your customers';

let container: HTMLDivElement;
let root: Root;

async function saveWith(limit: CustomerLimit, organizationIds: string[]) {
  customers.limit = limit;
  const policy = storedPolicy({ organizationIds });
  await act(async () => {
    root.render(
      <OsPolicyForm policyId={policy.id} initialValues={toFormValues(policy)} initialMachineIds={policy.machineIds} />,
    );
  });
  const button = [...container.querySelectorAll('button')].find(item => item.textContent?.trim() === 'Save');
  await act(async () => button?.click());
}

const placeholders = () => [...container.querySelectorAll('input')].map(input => input.placeholder);

beforeEach(() => {
  save.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('a policy with no customer', () => {
  it('a limited person reads that a customer is needed, at the field, and nothing is sent', async () => {
    await saveWith('limited', []);
    expect(save).not.toHaveBeenCalled();
    expect(container.textContent).toContain(REQUIRED);
    expect(placeholders()).toContain('Select Customers');
    expect(placeholders()).not.toContain('Show All Customers');
  });

  it('a person with every customer saves it for all of them, as before', async () => {
    await saveWith('every', []);
    expect(save).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain(REQUIRED);
    expect(placeholders()).toContain('Show All Customers');
  });
});

it('nothing is saved until it is known whether they are limited', async () => {
  await saveWith('loading', []);
  expect(save).not.toHaveBeenCalled();
  await saveWith('every', []);
  expect(save).toHaveBeenCalledOnce();
});

it('a limited person saves a policy of their customer', async () => {
  await saveWith('limited', ['org-1']);
  expect(save).toHaveBeenCalledOnce();
  expect(save.mock.calls[0]?.[0]).toMatchObject({ organizationIds: ['org-1'] });
});
