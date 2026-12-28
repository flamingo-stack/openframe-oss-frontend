/**
 * What a schedule rule with no customer is called (RBAC customer scope, CU-17tkuw6b742): the backend keeps a limited
 * person's rule to their customers, so "All Customers" would promise more than it does.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { ScheduleCriteriaFields, ScheduleCriteriaSummary } from './schedule-criteria-fields';

const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('@/app/(app)/devices/hooks/use-device-organizations', () => ({
  useDeviceOrganizations: () => [{ organizationId: 'org-1', name: 'Acme' }],
}));
vi.mock('@/app/components/shared', () => ({ NO_ITEMS: [], OrgAvatar: () => null }));
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const RULE = { organizationIds: [] as string[], deviceTypes: [], osTypes: [] };

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it.each<[CustomerLimit, string]>([
  ['every', 'All Customers'],
  ['limited', 'All Your Customers'],
])('%s: "%s" in the editor and in the summary', (limit, label) => {
  customers.limit = limit;
  act(() => root.render(<ScheduleCriteriaFields criteria={RULE} onChange={() => {}} deviceFilters={null} />));
  expect(container.querySelector('input')?.placeholder).toBe(label);

  act(() => root.render(<ScheduleCriteriaSummary criteria={RULE} />));
  expect(container.textContent).toContain(`Customer${label}`);
});

it('a rule of named customers names them, whoever reads it', () => {
  customers.limit = 'limited';
  act(() => root.render(<ScheduleCriteriaSummary criteria={{ ...RULE, organizationIds: ['org-1'] }} />));
  expect(container.textContent).toContain('CustomerAcme');
  expect(container.textContent).not.toContain('All Your Customers');
});
