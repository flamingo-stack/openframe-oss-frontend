// A link that names a customer the person does not have (RBAC customer scope, CU-17tkuw6b742), over the real session
// hooks: the page behind it must not read anything before the address is clean, and an emptied filter must not turn
// into "every customer" by itself.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { limitedTo, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';
import { CustomerParamsGate } from './customer-params-gate';

const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () => ({
  ...(await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
  authSessionQueryKey: ['auth', 'session'],
}));

const address = vi.hoisted(() => ({ pathname: '/tickets', search: '', replace: vi.fn() }));
const router = vi.hoisted(() => ({ replace: (href: string) => address.replace(href) }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => address.pathname,
  useSearchParams: () => new URLSearchParams(address.search),
}));

let queryClient: QueryClient;
let container: HTMLDivElement;
let root: Root;
/** The second read of `/me`: what it does, and when it answers. */
let answerSession: () => void;

function setScope(enabled: boolean) {
  useFeatureFlagsStore.getState().setFlags([
    { name: 'roles', enabled: true },
    { name: 'roles-customer-scope', enabled },
  ]);
}

async function open(href: string) {
  [address.pathname, address.search = ''] = href.split('?');
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <CustomerParamsGate>the page</CustomerParamsGate>
      </QueryClientProvider>,
    ),
  );
}

beforeEach(() => {
  person.me = limitedTo('own');
  setScope(true);
  address.replace.mockClear();
  queryClient = new QueryClient();
  vi.spyOn(queryClient, 'invalidateQueries').mockImplementation(
    () =>
      new Promise(resolve => {
        answerSession = resolve;
      }),
  );
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  useFeatureFlagsStore.getState().reset();
});

describe('CustomerParamsGate', () => {
  it('opens the page of a link that names nobody else, and asks for nothing', async () => {
    await open('/tickets?customer=own');
    expect(container.textContent).toBe('the page');
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });

  it('says the only customer was not found, once /me confirms it, and leaves clearing the filter to the person', async () => {
    await open('/tickets?view=list&customer=other');
    expect(container.textContent).toBe('');
    expect(queryClient.invalidateQueries).toHaveBeenCalledExactlyOnceWith({ queryKey: ['auth', 'session'] });

    await act(async () => answerSession());
    expect(container.textContent).toContain('This customer was not found');
    expect(container.textContent).not.toContain('the page');
    expect(address.replace).not.toHaveBeenCalled();

    const clear = [...container.querySelectorAll('button')].find(button => button.textContent === 'Clear filter');
    act(() => clear?.click());
    expect(address.replace).toHaveBeenCalledExactlyOnceWith('/tickets?view=list');
  });

  it('opens the page with their own customers when the link names others beside them', async () => {
    await open('/tickets?customer=own&customer=other');
    await act(async () => answerSession());
    expect(address.replace).toHaveBeenCalledExactlyOnceWith('/tickets?customer=own');
    expect(container.textContent).toBe('');
    await open('/tickets?customer=own');
    expect(container.textContent).toBe('the page');
  });

  it('lets a customer given a moment ago through', async () => {
    await open('/tickets?customer=other');
    person.me = limitedTo('own', 'other');
    await open('/tickets?customer=other');
    expect(container.textContent).toBe('the page');
    expect(address.replace).not.toHaveBeenCalled();
  });

  it('holds the page while only the flags are awaited: it would ask for the outside customer and be refused', async () => {
    useFeatureFlagsStore.getState().reset();
    await open('/tickets?customer=other');
    expect(container.textContent).toBe('');
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
    await open('/tickets?customer=own');
    expect(container.textContent).toBe('the page');

    await open('/tickets?customer=other');
    act(() => setScope(false));
    expect(container.textContent).toBe('the page');
  });

  it('leaves the page its own loading state until /me answers: its requests wait for the same answer', async () => {
    person.me = null;
    await open('/tickets?customer=other');
    expect(container.textContent).toBe('the page');
  });

  it('checks nothing with roles-customer-scope off', async () => {
    setScope(false);
    await open('/tickets?customer=other');
    expect(container.textContent).toBe('the page');
    expect(queryClient.invalidateQueries).not.toHaveBeenCalled();
  });
});
