/**
 * A group page's header breadcrumbs (CU-17tkuw6e71m), over the real page frame:
 * - opened from a customer: "Customers / <customer> / Group Details", the customer linking to the tab Back goes to;
 *   a bar while its name loads, no level when it cannot be read, and nothing read while the page's gate is out
 * - opened from a user (no customer): "Customers / Group Details", as before, and no customer read
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, Observable, RecordSource, Store } from 'relay-runtime';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InColumn, readCrumbs } from '@/app/components/shared/column-crumbs.fixtures';
import { routes } from '@/lib/routes';

const env = vi.hoisted(() => ({
  /** The ids the customer's read was asked for (null: asked for nothing). */
  customerReads: [] as (string | null | undefined)[],
  customer: {
    organization: null as { name: string } | null,
    isLoading: false,
    isOffline: false,
    error: null as string | null,
  },
}));

// Vitest runs no Relay Babel transform: the page's query resolves to its compiled artifact, as the transform makes it.
vi.mock('react-relay', async importOriginal => {
  const { default: groupDetailViewQuery } = await import('@/__generated__/groupDetailViewQuery.graphql');
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return {
    // CommonJS: the provider is only on `default`.
    ...actual.default,
    ...actual,
    graphql: (strings: TemplateStringsArray) =>
      /query\s+groupDetailViewQuery\b/.test(strings.join('')) ? groupDetailViewQuery : {},
  };
});
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock('@/app/hooks/use-safe-back', () => ({ useSafeBack: () => () => {} }));
vi.mock('@/app/(app)/customers/hooks/use-customer-details', () => ({
  // As the real one: no id, no read (idle, nothing to name).
  useCustomerDetails: (id?: string | null) => {
    env.customerReads.push(id);
    return id ? env.customer : { organization: null, isLoading: false, error: null };
  },
}));
vi.mock('./group-cards', () => ({ GroupCards: () => null }));
vi.mock('./group-members-table', () => ({ GroupMembersSection: () => null }));

import { GroupDetailView } from './group-detail-view';

/** jsdom has no `ResizeObserver`; the title block measures its title with one: an observer that never fires. */
class IdleResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => vi.stubGlobal('ResizeObserver', IdleResizeObserver));
afterAll(() => vi.unstubAllGlobals());

/** The group's record never arrives: its title is a constant, drawn from the first paint. */
const pendingEnvironment = () =>
  new Environment({
    network: Network.create(() => Observable.create(() => {})),
    store: new Store(new RecordSource()),
  });

const CUSTOMER_GROUPS = routes.customers.details('org-1', { tab: 'user-groups' });

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  env.customerReads = [];
  env.customer = { organization: { name: 'Acme Corp' }, isLoading: false, isOffline: false, error: null };
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function open(props: { customerId?: string; loading?: boolean }) {
  act(() =>
    root.render(
      <RelayEnvironmentProvider environment={pendingEnvironment()}>
        <InColumn>
          <GroupDetailView id="group-1" {...props} />
        </InColumn>
      </RelayEnvironmentProvider>,
    ),
  );
}

describe("a group page's header breadcrumbs (CU-17tkuw6e71m)", () => {
  it('puts the customer it was opened from between Customers and the page, linking to its groups', () => {
    open({ customerId: 'org-1' });
    expect(readCrumbs(container)).toEqual({
      title: 'Group Details',
      titleLoading: false,
      parents: [{ label: 'Acme Corp', href: CUSTOMER_GROUPS }],
    });
    expect(env.customerReads.at(-1)).toBe('org-1');
  });

  it('draws a bar for the customer while its name loads', () => {
    env.customer = { organization: null, isLoading: true, isOffline: false, error: null };
    open({ customerId: 'org-1' });
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: CUSTOMER_GROUPS, loading: true }]);
  });

  it('keeps the bar while the read waits offline: unanswered is not failed', () => {
    // A paused query (offline) is not loading by queryState's rule, and has neither data nor an error.
    env.customer = { organization: null, isLoading: false, isOffline: true, error: null };
    open({ customerId: 'org-1' });
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: CUSTOMER_GROUPS, loading: true }]);
  });

  it('leaves the customer out when its name cannot be read', () => {
    env.customer = { organization: null, isLoading: false, isOffline: false, error: 'Customer not found' };
    open({ customerId: 'org-1' });
    expect(readCrumbs(container)).toEqual({ title: 'Group Details', titleLoading: false, parents: [] });
  });

  it("draws a bar and reads nothing while the page's gate is out", () => {
    open({ customerId: 'org-1', loading: true });
    expect(readCrumbs(container)?.parents).toEqual([{ label: '', href: CUSTOMER_GROUPS, loading: true }]);
    expect(env.customerReads.every(id => id === null)).toBe(true);
  });

  it('adds no level for a group opened from a user, and reads no customer', () => {
    open({});
    expect(readCrumbs(container)).toEqual({ title: 'Group Details', titleLoading: false, parents: [] });
    expect(env.customerReads).toEqual([]);
  });
});
