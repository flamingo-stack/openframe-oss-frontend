/**
 * The Email to ticket routes (RBAC), all of them in the Tickets area: every page needs its View, and connecting or
 * editing a mailbox its Manage. Denied, each shows the access message and does not mount its page, so no refused read
 * or write is sent.
 */
import { act, type ComponentType, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
const access = vi.hoisted(() => ({ gate: 'allowed' as 'loading' | 'allowed' | 'denied', asked: [] as string[] }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => true,
  usePermissionGate: (permission: string) => {
    access.asked.push(permission);
    return access.gate;
  },
}));

import EditMailboxLayout from './edit/layout';
import EmailToTicketLayout from './layout';
import NewMailboxLayout from './new/layout';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  access.asked = [];
  customers.limit = 'every';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(Layout: ComponentType<{ children: ReactNode }>, gate: typeof access.gate) {
  access.gate = gate;
  act(() =>
    root.render(
      <Layout>
        <p>the page</p>
      </Layout>,
    ),
  );
  return container.textContent;
}

describe.each([
  ['every page', EmailToTicketLayout, 'TICKETS_VIEW', 'No access to Tickets'],
  ['Connect mailbox (new)', NewMailboxLayout, 'TICKETS_MANAGE', 'Read-only access to Tickets'],
  ['Edit Mailbox (edit)', EditMailboxLayout, 'TICKETS_MANAGE', 'Read-only access to Tickets'],
] as const)('%s', (_, Layout, permission, title) => {
  it(`denied without ${permission}: the access message, the page not mounted`, () => {
    expect(render(Layout, 'denied')).not.toContain('the page');
    expect(access.asked).toContain(permission);
    expect(container.querySelector('h1')?.textContent).toBe(title);
  });

  it(`with ${permission}: the page`, () => {
    expect(render(Layout, 'allowed')).toBe('the page');
  });
});

it('Connect mailbox for a person limited to some customers: a new mailbox is for every customer', () => {
  customers.limit = 'limited';
  const text = render(NewMailboxLayout, 'allowed');
  expect(text).toContain('Needs access to every customer');
  expect(text).not.toContain('the page');
  expect(render(EditMailboxLayout, 'allowed')).toBe('the page');
});
