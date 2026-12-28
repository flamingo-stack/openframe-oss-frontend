'use no memo';

/**
 * A new cloud tenant of a person limited to some customers names a customer from the start (RBAC customer scope,
 * CU-17tkuw6b742): without one it would be out of their own reach. Nobody else sees the field, and what they send is as
 * before.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { DirectoryProvider } from '@/generated/schema-enums';
import { NewTenantView } from './new-tenant-view';

const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
const commit = vi.hoisted(() => vi.fn());

vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
// vitest runs without the Relay transform: the graphql tags must not run.
vi.mock('react-relay', () => ({ graphql: () => null, useMutation: () => [commit, false] }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: () => {} }) }));
vi.mock('../shared/tenant-form-frame', () => ({
  GENERATE_LINK_LABEL: 'Generate Connection Link',
  TenantFormFrame: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('../tenant-form/provider-field', async () => {
  const { useEffect } = await import('react');
  return {
    ProviderField: ({ onOffered }: { onOffered: (offered: string[]) => void }) => {
      useEffect(() => onOffered(['MICROSOFT_365']), [onOffered]);
      return null;
    },
  };
});
vi.mock('../tenant-form/customer-select', () => ({
  CustomerSelect: ({ value, onChange }: { value: string; onChange: (id: string) => void }) => (
    <button onClick={() => onChange('org-1')}>{`Customer: ${value || 'none'}`}</button>
  ),
}));

let container: HTMLDivElement;
let root: Root;

const button = (label: string) =>
  [...container.querySelectorAll('button')].find(item => item.textContent?.trim().startsWith(label));

async function type(placeholder: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`);
  if (!input) throw new Error(`no field ${placeholder}`);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function fill(limit: CustomerLimit) {
  customers.limit = limit;
  await act(async () => root.render(<NewTenantView />));
  await type('Enter Domain Name', 'contoso.com');
  await type('Enter Connection Name', 'Contoso');
}

const sent = () => commit.mock.calls.map(([{ variables }]) => variables.input);
const CONTOSO = { provider: DirectoryProvider.MICROSOFT_365, domain: 'contoso.com', name: 'Contoso' };

beforeEach(() => {
  commit.mockClear();
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it('a limited person: no link before a customer is picked, and the customer goes with the create', async () => {
  await fill('limited');
  expect(button('Generate')?.disabled).toBe(true);

  await act(async () => button('Customer: none')?.click());
  expect(button('Customer: org-1')).toBeDefined();
  expect(button('Generate')?.disabled).toBe(false);
  await act(async () => button('Generate')?.click());
  expect(sent()).toEqual([{ ...CONTOSO, organizationId: 'org-1' }]);
});

it('not known yet whether they are limited: no link, and none after the answer without a customer', async () => {
  await fill('loading');
  expect(button('Customer')).toBeUndefined();
  expect(button('Generate')?.disabled).toBe(true);

  customers.limit = 'limited';
  await act(async () => root.render(<NewTenantView />));
  expect(button('Generate')?.disabled).toBe(true);
  await act(async () => button('Customer: none')?.click());
  expect(button('Generate')?.disabled).toBe(false);
});

it('everybody else: no customer field, and nothing about a customer is sent', async () => {
  await fill('every');
  expect(button('Customer')).toBeUndefined();
  await act(async () => button('Generate')?.click());
  expect(sent()).toStrictEqual([CONTOSO]);
});
