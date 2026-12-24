/**
 * The Status funnel and the list agree on what a link ticks (CU-17tkuw6h6c3): a status the list does not apply is
 * ticked in neither. Left out is the profiles list's own status, so it is known only with `client-identity` on.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

const gate = vi.hoisted(() => ({ identity: 'off' }));
const funnel = vi.hoisted(() => ({ pick: (_status: string[]): void => undefined }));
// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown> & { default?: Record<string, unknown> }>()),
  graphql: () => ({}),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: () => {},
    replace: (url: string) => window.history.replaceState(null, '', url),
    back: () => {},
  }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('../../../cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useClientIdentityGate: () => gate.identity,
}));
vi.mock('./directory-users-table', () => ({
  DirectoryUsersTable: ({ backendFilters, selections }: { backendFilters: unknown; selections: UserSelections }) => (
    <output data-sent={JSON.stringify(backendFilters)} data-ticked={selections.status.join()} />
  ),
}));
vi.mock('./user-profiles-table', () => ({
  ProfilesTable: ({
    query,
    selections,
    onSelectionsChange,
  }: {
    query: unknown;
    selections: UserSelections;
    onSelectionsChange: (next: UserSelections) => void;
  }) => {
    funnel.pick = status => onSelectionsChange({ ...selections, status });
    return <output data-sent={JSON.stringify(query)} data-ticked={selections.status.join()} />;
  },
}));

import type { UserSelections } from './users-filter';
import { UsersView } from './users-view';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubLayoutApis();
  useFeatureFlagsStore.setState({ flags: { roles: true }, isLoaded: true });
  person.me = everythingBut();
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

/** What the list is sent and what its Status funnel draws as ticked, for a link to `/users`. */
function open(identity: 'on' | 'off', search: string) {
  gate.identity = identity;
  window.history.replaceState(null, '', `/users${search}`);
  return draw();
}

function draw() {
  act(() => root.render(<UsersView />));
  const list = container.querySelector('output');
  return { sent: JSON.parse(list?.dataset.sent ?? '""'), ticked: list?.dataset.ticked };
}

describe('the statuses of a link to Users', () => {
  it.each([
    ['?status=LEFT_OUT', null, ''],
    ['?status=FOO', null, ''],
    ['?status=LEFT_OUT&status=ACTIVE', { statuses: ['ACTIVE'] }, 'ACTIVE'],
  ])('with client-identity off, %s ticks only what the list applies', (search, sent, ticked) => {
    expect(open('off', search)).toEqual({ sent, ticked });
  });

  it.each([
    ['?status=FOO', null, ''],
    ['?status=FOO&status=ACTIVE', { list: 'profiles', filter: { statuses: ['ACTIVE'] } }, 'ACTIVE'],
    ['?status=LEFT_OUT', { list: 'leftOut', filter: {} }, 'LEFT_OUT'],
    ['?status=DEPROVISIONED', { list: 'profiles', filter: { deprovisioned: true } }, 'DEPROVISIONED'],
    ['?status=ACTIVE&status=LEFT_OUT', { list: 'leftOut', filter: {} }, 'LEFT_OUT'],
    ['?status=DEPROVISIONED&status=ACTIVE', { list: 'profiles', filter: { deprovisioned: true } }, 'DEPROVISIONED'],
  ])('with it on, %s ticks only what the list applies, Left out included', (search, sent, ticked) => {
    expect(open('on', search)).toEqual({ sent, ticked });
  });

  it('takes a pick of a status the link named and the list had dropped', () => {
    open('on', '?status=ACTIVE&status=LEFT_OUT');
    act(() => funnel.pick(['LEFT_OUT', 'ACTIVE']));
    expect(new URLSearchParams(window.location.search).getAll('status')).toEqual(['ACTIVE']);
    expect(draw()).toEqual({ sent: { list: 'profiles', filter: { statuses: ['ACTIVE'] } }, ticked: 'ACTIVE' });
  });
});
