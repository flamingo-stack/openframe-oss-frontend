/**
 * RBAC (CU-17tkuw6b73x): the people are the Customers area's, but the Left out accounts and a customer's possible
 * duplicates are read with View on Cloud tenants. Without it the list offers neither and sends neither request. Add
 * Contact writes a Cloud tenants record: without Manage it is drawn disabled.
 */
import { act, Suspense, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
// Vitest runs no Relay Babel transform, so the tag resolves to its compiled artifact, as the transform makes it.
vi.mock('react-relay', async importOriginal => {
  const artifact = (await import('@/__generated__/useProfileFiltersQuery.graphql')).default;
  const actual = await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>();
  return { ...actual.default, ...actual, graphql: () => artifact };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('../../../cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => 'on',
}));
vi.mock('../possible-duplicates/possible-duplicates-banner', () => ({
  PossibleDuplicatesBanner: () => <output data-part="duplicates" />,
}));
vi.mock('./add-contact-modal', () => ({ AddContactModal: () => <output data-part="add-contact" /> }));
vi.mock('./directory-users-table', () => ({ DirectoryUsersTable: () => null }));
vi.mock('./user-profiles-table', async () => {
  const { useLoadingScope } = await import('@flamingo-stack/openframe-frontend-core/components/ui');
  return {
    ProfilesTable: function List({
      query,
      selections,
    }: {
      query: ProfileListQuery | null;
      selections: UserSelections;
    }) {
      const waits = useLoadingScope();
      return <output data-part="list">{waits ? 'waits' : `${query?.list ?? 'all'} ${selections.status}`}</output>;
    },
  };
});

import type { ProfileListQuery } from './profiles-filter';
import { useProfileFilters } from './use-profile-filters';
import type { UserFilterOptions } from './use-user-filters';
import type { UserSelections } from './users-filter';
import { UsersView } from './users-view';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  useFeatureFlagsStore.getState().reset();
  window.history.replaceState(null, '', '/');
});

const WITHOUT_TENANTS = everythingBut('CLOUD_TENANTS_VIEW', 'CLOUD_TENANTS_MANAGE');
const part = (name: string) => container.querySelector(`[data-part=${name}]`);

function openAs(me: TestPerson['me'], { search = '', organizationId }: { search?: string; organizationId?: string }) {
  window.history.replaceState(null, '', `/users${search}`);
  person.me = me;
  act(() => root.render(<UsersView organizationId={organizationId} />));
}

describe('UsersView', () => {
  it("draws a customer's possible duplicates only with View on Cloud tenants", () => {
    openAs(everythingBut(), { organizationId: 'org-1' });
    expect(part('duplicates')).not.toBeNull();
    openAs(WITHOUT_TENANTS, { organizationId: 'org-1' });
    expect(part('duplicates')).toBeNull();
    expect(part('list')?.textContent).toBe('all ');
    openAs(null, { organizationId: 'org-1' });
    expect(part('duplicates')).toBeNull();
  });

  it('opens Add Contact only with Manage on Cloud tenants', () => {
    const addContact = () =>
      [...container.querySelectorAll('button')].find(button => button.textContent === 'Add Contact');
    openAs(everythingBut('CLOUD_TENANTS_MANAGE'), {});
    expect(addContact()?.disabled).toBe(true);
    act(() => addContact()?.click());
    expect(part('add-contact')).toBeNull();
    openAs(everythingBut(), {});
    act(() => addContact()?.click());
    expect(part('add-contact')).not.toBeNull();
  });

  it.each([
    ['with it, the accounts', everythingBut(), 'leftOut LEFT_OUT'],
    ['without it, the people', WITHOUT_TENANTS, 'all '],
    ['until /me answers, nothing yet', null, 'waits'],
  ])('opens a link that ticks Left out: %s', (_, me, list) => {
    openAs(me, { search: '?status=LEFT_OUT' });
    expect(part('list')?.textContent).toBe(list);
  });

  it('keeps the other statuses of a link, and does not hold the list for them', () => {
    openAs(WITHOUT_TENANTS, { search: '?status=SUSPENDED' });
    expect(part('list')?.textContent).toBe('profiles SUSPENDED');
    openAs(null, { search: '?status=SUSPENDED' });
    expect(part('list')?.textContent).toBe('profiles SUSPENDED');
  });
});

describe('useProfileFilters', () => {
  const NONE: UserSelections = { customer: [], status: [], license: [] };
  let latest: UserFilterOptions | null = null;

  function Probe() {
    const options = useProfileFilters(undefined, '', null, NONE);
    // Recorded after the commit, never during render (react-hooks/globals).
    useEffect(() => {
      latest = options;
    });
    return null;
  }

  it.each([
    ['with View on Cloud tenants', everythingBut(), ['DEPROVISIONED', 'LEFT_OUT']],
    ['without it', WITHOUT_TENANTS, ['DEPROVISIONED']],
  ])('offers Left out %s', async (_, me, statuses) => {
    person.me = me;
    const profileFilters = { customers: [], statuses: [], licenses: [], deprovisioned: 2, leftOut: 3 };
    const environment = new Environment({
      network: Network.create(() => Promise.resolve({ data: { profileFilters } }) as never),
      store: new Store(new RecordSource()),
    });
    await act(async () => {
      root.render(
        <RelayEnvironmentProvider environment={environment}>
          <Suspense fallback={null}>
            <Probe />
          </Suspense>
        </RelayEnvironmentProvider>,
      );
      await new Promise(resolve => setTimeout(resolve, 0));
    });
    expect(latest?.statuses.map(option => option.value)).toEqual(statuses);
  });
});
