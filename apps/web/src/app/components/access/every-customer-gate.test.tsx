// The access message where a person's customers close a page, not their role (RBAC customer scope, CU-17tkuw6b742).

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import { AreaRestrictedScreen } from './area-restricted-screen';
import { EveryCustomerGate } from './every-customer-gate';

const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', () => ({ useCustomerLimit: () => customers.limit }));
vi.mock('@/app/hooks/use-permission-gate', () => ({ useAccessAnswered: () => true }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

function gate(limit: CustomerLimit): string {
  customers.limit = limit;
  act(() =>
    root.render(
      <InColumn>
        <EveryCustomerGate
          subject="A new mailbox"
          page={{ title: 'New Mailbox', breadcrumbs: [{ label: 'Mailboxes', href: '/mailboxes' }] }}
        >
          the page
        </EveryCustomerGate>
      </InColumn>,
    ),
  );
  return container.textContent ?? '';
}

describe('EveryCustomerGate', () => {
  it('opens for a person with every customer', () => {
    expect(gate('every')).toBe('the page');
  });

  it('says why to a limited person, under its own breadcrumbs and no back button', () => {
    const text = gate('limited');
    expect(text).toContain('Needs access to every customer');
    expect(text).toContain('A new mailbox covers every customer, and you have access to some of them.');
    expect(text).not.toContain('the page');
    expect(readCrumbs(container)).toMatchObject({
      title: 'New Mailbox',
      parents: [{ label: 'Mailboxes', href: '/mailboxes' }],
    });
    expect(container.querySelector('button')).toBeNull();
  });

  it('says nothing before the answer', () => {
    expect(gate('loading')).not.toContain('Needs access');
  });
});

describe('AreaRestrictedScreen', () => {
  const screen = (limit: CustomerLimit, permission: 'MONITORING_VIEW' | 'DEVICES_VIEW') => {
    customers.limit = limit;
    act(() => root.render(<AreaRestrictedScreen permission={permission} />));
    return container.textContent ?? '';
  };

  it('Monitoring for a limited person: their customers close it, not their role (decision 2)', () => {
    expect(screen('limited', 'MONITORING_VIEW')).toContain(
      'Monitoring covers every customer, and you have access to some of them.',
    );
  });

  it('keeps the message about the role for everyone else, and on any other area', () => {
    expect(screen('every', 'MONITORING_VIEW')).not.toContain('covers every customer');
    expect(screen('limited', 'DEVICES_VIEW')).not.toContain('covers every customer');
  });
});
