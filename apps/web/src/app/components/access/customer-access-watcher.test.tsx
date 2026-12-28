// An admin changes a person's customers while they work, or while the app is closed (RBAC customer scope,
// CU-17tkuw6b742): what was read about a customer taken away must not stay, a customer added must not cost a form.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { CustomerAccessWatcher } from './customer-access-watcher';

const person = vi.hoisted((): TestPerson & { userId: string } => ({ me: null, userId: 'u1' }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () => {
  const session = (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person);
  return {
    ...session,
    useAuthSession: () => ({ ...session.useAuthSession(), user: person.me && { id: person.userId } }),
  };
});

const mingo = vi.hoisted(() => ({ clearContext: vi.fn(), clearRecentViews: vi.fn() }));
vi.mock('@/app/(app)/mingo/stores/mingo-context-store', () => ({
  clearMingoContext: mingo.clearContext,
  useMingoContextStore: { getState: () => ({ clearRecentViews: mingo.clearRecentViews }) },
}));
const customerLists = vi.hoisted(() => vi.fn());
vi.mock('@/app/(app)/customers/utils/invalidate-customer-queries', () => ({
  invalidateCustomerQueries: customerLists,
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  ticketOptionsQueryKeys: { allOrganizations: ['ticket-options', 'organizations'] },
}));

const reload = vi.fn();
let root: Root;
let queryClient: QueryClient;

function become(me: TestPerson['me']) {
  person.me = me;
  act(() =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <CustomerAccessWatcher />
      </QueryClientProvider>,
    ),
  );
}

function setScopeOn() {
  useFeatureFlagsStore.getState().setFlags([
    { name: 'roles', enabled: true },
    { name: 'roles-customer-scope', enabled: true },
  ]);
}

const everyCustomer = { ...everythingBut(), customers: { all: true, items: [] } };

beforeEach(() => {
  window.localStorage.clear();
  vi.clearAllMocks();
  person.userId = 'u1';
  vi.stubGlobal('location', { ...window.location, reload });
  setScopeOn();
  queryClient = new QueryClient();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllGlobals();
  useFeatureFlagsStore.getState().reset();
});

const touched = () => [reload, mingo.clearContext, customerLists].map(spy => spy.mock.calls.length);

describe('CustomerAccessWatcher', () => {
  it('does nothing while the customers stay the same, in whichever order /me lists them', () => {
    become(limitedTo('a', 'b'));
    mingo.clearRecentViews.mockClear();
    become(limitedTo('b', 'a'));
    expect(touched()).toEqual([0, 0, 0]);
    expect(mingo.clearRecentViews).not.toHaveBeenCalled();
  });

  it("a customer taken away: forgets the chat's context and loads the app again", () => {
    become(limitedTo('a', 'b'));
    become(limitedTo('a'));
    expect(touched()).toEqual([1, 1, 0]);
  });

  it('every customer taken down to one is a loss too', () => {
    become(everyCustomer);
    become(limitedTo('a'));
    expect(touched()).toEqual([1, 1, 0]);
  });

  it('a customer added: reads only the customer lists again, so an open form stays', () => {
    const invalidated = vi.spyOn(queryClient, 'invalidateQueries');
    become(limitedTo('a'));
    become(limitedTo('a', 'b'));
    expect(touched()).toEqual([0, 0, 1]);
    expect(invalidated).toHaveBeenCalledExactlyOnceWith({ queryKey: ['ticket-options', 'organizations'] });
  });

  it('waits for /me: a session read again is not a loss', () => {
    become(limitedTo('a'));
    become(null);
    become(limitedTo('a'));
    expect(touched()).toEqual([0, 0, 0]);
  });

  it('a customer taken away while the app was closed: the recent records go on the next visit, with no reload', () => {
    become(limitedTo('a', 'b'));
    act(() => root.unmount());
    mingo.clearRecentViews.mockClear();

    root = createRoot(document.createElement('div'));
    become(limitedTo('a'));
    expect(mingo.clearRecentViews).toHaveBeenCalledOnce();
    expect(touched()).toEqual([0, 0, 0]);
  });

  it('another person signing in on the same document is not a change of the first one', () => {
    become(limitedTo('a', 'b'));
    person.userId = 'u2';
    become(limitedTo('c'));
    expect(touched()).toEqual([0, 0, 0]);
  });

  it('flags that arrive after /me are not a loss: an app opened offline does not load again', () => {
    // As after a failed flags request: loaded, with no flag in it.
    useFeatureFlagsStore.getState().reset();
    useFeatureFlagsStore.getState().setLoaded();
    become(limitedTo('a'));
    act(() => setScopeOn());
    become(limitedTo('a'));
    expect(touched()).toEqual([0, 0, 0]);

    become(limitedTo('b'));
    expect(touched()).toEqual([1, 1, 0]);
  });

  it('with roles-customer-scope off it neither acts nor stores anything', () => {
    useFeatureFlagsStore.getState().setFlags([{ name: 'roles', enabled: true }]);
    become(limitedTo('a', 'b'));
    become(limitedTo('a'));
    expect(touched()).toEqual([0, 0, 0]);
    expect(mingo.clearRecentViews).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('customer-scope-seen')).toBeNull();
  });
});
