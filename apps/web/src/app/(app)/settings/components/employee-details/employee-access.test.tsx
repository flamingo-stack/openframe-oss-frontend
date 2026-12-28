/**
 * An employee's page with roles on (CU-17tkuw6b73z): the one role, every customer by name and when they joined. Over the
 * real gates, readers and Relay store; only the server is answered here. The menu is in `employee-details-header.test`.
 */

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { answerFeatureFlags } from '@/app/components/shared/feature-flags.fixtures';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import type { TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { formatDate } from '@/lib/format-date';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () => {
  const { sessionOf } = await import('@/app/hooks/permission-gate.fixtures');
  return sessionOf(person);
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/settings/employees/details',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));
// The page's header is a test of its own.
vi.mock('./employee-details-header', () => ({ EmployeeDetailsHeader: () => null }));

import {
  customers,
  NIGHT_SHIFT,
  openPage,
  resetServer,
  server,
  userNode,
} from '../employees/employees-access.fixtures';
import { EmployeeDetailsContent } from './employee-details-content';

const open = () => openPage(<EmployeeDetailsContent userId="u-1" />);
const text = () => document.body.textContent;

beforeEach(() => {
  stubLayoutApis();
  resetServer(person);
});

afterEach(() => {
  unmountAll();
  document.body.innerHTML = '';
});

it('names the role and every customer, and when the person joined', async () => {
  server.people = [
    userNode('u-1', 'Maya', {
      role: NIGHT_SHIFT,
      customers: customers(['org-raw-initech', 'org-raw-acme', 'org-raw-globex']),
    }),
  ];
  await open();
  expect(text()).toContain('Night shiftRole');
  expect(text()).toContain('Acme, Globex, InitechCustomers');
  expect(text()).toContain(`${formatDate('2026-03-14T09:00:00Z')}Joined`);
});

it.each([
  ['every customer', customers('all'), 'Every customerCustomers'],
  ['none', customers([]), 'No customersCustomers'],
])('%s, in words', async (_name, given, expected) => {
  server.people = [userNode('u-1', 'Maya', { customers: given })];
  await open();
  expect(text()).toContain(expected);
});

it('access the signed-in person may not see is hidden, never empty', async () => {
  server.people = [userNode('u-1', 'Maya', { role: null, customers: null })];
  await open();
  expect(text()).toContain('HiddenNeeds View on Users and rolesRole');
  expect(text()).toContain('HiddenNeeds View on Users and rolesCustomers');
});

it('roles off: the card of before', async () => {
  answerFeatureFlags({});
  server.people = [userNode('u-1', 'Maya', { roles: ['ADMIN'] })];
  await open();
  expect(text()).toContain('ADMINRole');
  expect(text()).not.toContain('Customers');
  expect(text()).not.toContain('Joined');
});
