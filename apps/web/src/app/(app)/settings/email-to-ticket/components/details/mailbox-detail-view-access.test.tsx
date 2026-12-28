/**
 * A mailbox's page and RBAC (CU-17tkuw6b73x): what it asks of the person is Manage on Tickets, and every action it
 * draws, the ones its forwarding and sign-in add too, waits for it.
 */
import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { ForwardingTestState, MailboxAction, MailboxReceivingState } from '@/generated/schema-enums';

const denied = vi.hoisted(() => new Set<string>());
/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: () => {} }) }));
const mailbox = vi.hoisted(() => ({ defaultOrganization: null as { id: string } | null }));
// Vitest runs no Relay Babel transform: the page reads this mailbox, whatever its `graphql` tags are.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useLazyLoadQuery: () => ({
    mailbox: {
      id: 'mailbox-1',
      supportAddress: 'support@acme.test',
      setUpAt: '2026-12-01',
      defaultOrganization: mailbox.defaultOrganization,
    },
  }),
  useFragment: () => ({
    actions: [MailboxAction.CHECK_FORWARDING],
    receivingState: MailboxReceivingState.RECEIVING,
    lastTest: { state: ForwardingTestState.PASSED, deadlineAt: null },
  }),
}));
vi.mock('../forwarding/use-forwarding-test', () => ({
  useForwardingTest: () => ({ isStarting: false, waiting: false, run: () => {} }),
}));
vi.mock('../sign-in/use-sign-in-action', () => ({ useSignInAction: () => ({ running: false, onClick: () => {} }) }));
vi.mock('./disconnect-mailbox-dialog', () => ({ DisconnectMailboxDialog: () => null }));
vi.mock('./mailbox-detail-tabs', () => ({ MailboxDetailTabs: () => null }));
vi.mock('./mailbox-stats', () => ({ MailboxStats: () => null }));
vi.mock('./mailbox-summary-card', () => ({ MailboxSummaryCard: () => null }));
const drawn = vi.hoisted(() => ({ actions: [] as PageActionButton[] }));
vi.mock('../shared/mailbox-page-frame', () => ({
  MailboxPageFrame: ({ actions = [], children }: { actions?: PageActionButton[]; children: ReactNode }) => {
    drawn.actions = actions;
    return children;
  },
}));

import { MailboxDetailView } from './mailbox-detail-view';

let root: Root;

beforeEach(() => {
  denied.clear();
  customers.limit = 'every';
  mailbox.defaultOrganization = null;
  root = createRoot(document.createElement('div'));
});

afterEach(() => act(() => root.unmount()));

async function requirements(...without: string[]) {
  for (const permission of without) denied.add(permission);
  await act(async () => root.render(<MailboxDetailView id="mailbox-1" />));
  return drawn.actions.map(action => [action.label, action.requires?.met]);
}

const ACTIONS = ['Disconnect', 'Edit Mailbox', 'Check Forwarding', 'Sign In'];

it('without Manage on Tickets every action is locked, and says so', async () => {
  expect(await requirements('TICKETS_MANAGE')).toEqual(ACTIONS.map(label => [label, false]));
  expect(drawn.actions[0]?.requires?.reason).toBe('Needs TICKETS_MANAGE');
});

it('with it they are open, whatever the person has on Settings', async () => {
  expect(await requirements('SETTINGS_VIEW', 'SETTINGS_MANAGE')).toEqual(ACTIONS.map(label => [label, true]));
});

it('a mailbox of every customer is only read by a person limited to some of them; one of their customer is theirs', async () => {
  customers.limit = 'limited';
  expect(await requirements()).toEqual(ACTIONS.map(label => [label, false]));
  expect(drawn.actions[0]?.requires?.reason).toBe('Needs access to every customer');

  mailbox.defaultOrganization = { id: 'organization-1' };
  expect(await requirements()).toEqual(ACTIONS.map(label => [label, true]));
});
