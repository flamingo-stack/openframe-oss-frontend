/**
 * The tabs of a person's page (Figma "IAM 20261225", 3.1, 3.6, 7.1): Groups and Licences only for someone who lives in a
 * directory, and where a link to a tab that went leads. RBAC (CU-17tkuw6b73x): the page is the Customers area's; the
 * tickets they raised are read under Tickets, so that tab is there only for a person with View on Tickets.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { profilePage_profile$key } from '@/__generated__/profilePage_profile.graphql';
import { everythingBut, type TestPerson } from '@/app/hooks/permission-gate.fixtures';
import { useFeatureFlagsStore } from '@/stores/feature-flags-store';

// The real permission gates over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
vi.mock('react-relay', () => ({ graphql: () => ({}), useFragment: (_fragment: unknown, key: unknown) => key }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
/** The account tabs whose read fails. */
const failing = vi.hoisted(() => new Set<string>());
vi.mock('../user-detail/user-groups-tab', () => ({
  UserGroupsTab: ({ id }: { id: string }) => {
    if (failing.has('groups')) throw new Error('502');
    return <output>groups of {id}</output>;
  },
}));
vi.mock('../user-detail/user-licences-tab', () => ({ UserLicencesTab: () => <output>licences</output> }));
vi.mock('./deprovisioned-notice', () => ({ DeprovisionedNotice: () => null }));
vi.mock('./profile-account-picker', () => ({ AccountPicker: () => null }));
vi.mock('./profile-accounts-tab', () => ({ ProfileAccountsTab: () => <output>accounts</output> }));
vi.mock('./profile-overview-tab', () => ({ ProfileOverviewTab: () => <output>overview</output> }));
vi.mock('./profile-tickets-tab', () => ({ ProfileTicketsTab: () => <output>tickets</output> }));
vi.mock('./profile-title', () => ({ ProfileTitle: () => null }));

import { ProfilePage } from './profile-page';

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  person.me = everythingBut();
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

const live = (id: string) => ({ id, status: 'ACTIVE' });
const CONTACT = { id: 'profile-1', deprovisionedSince: null, directoryAccounts: [] as ReturnType<typeof live>[] };

const drawn = () => ({
  tabs: [...container.querySelectorAll('button')].map(b => b.textContent?.trim()),
  open: container.querySelector('output')?.textContent,
});

function open(search: string, profile: object = CONTACT) {
  window.history.replaceState(null, '', `/users/details?id=profile-1${search}`);
  act(() => root.render(<ProfilePage profile={profile as unknown as profilePage_profile$key} />));
  return drawn();
}

function openTicketsAs(me: TestPerson['me']) {
  person.me = me;
  return open('&tab=tickets');
}

describe("a person's tabs", () => {
  const USER = { ...CONTACT, directoryAccounts: [live('a-1'), live('a-2')] };
  const ALL = ['Overview', 'Accounts and Devices', 'Groups', 'Licences', 'Tickets'];
  const NO_DIRECTORY = ['Overview', 'Accounts and Devices', 'Tickets'];

  it('has Groups and Licences for a user, of the account in the URL or the first', () => {
    expect(open('', USER)).toEqual({ tabs: ALL, open: 'overview' });
    expect(open('&tab=user-groups', USER).open).toBe('groups of a-1');
    expect(open('&tab=user-groups&account=a-2', USER).open).toBe('groups of a-2');
  });

  it.each([
    ['a contact', CONTACT],
    ['a deprovisioned person', { ...USER, deprovisionedSince: '2026-12-01T10:00:00Z' }],
    [
      'a person whose only account was deleted',
      { ...CONTACT, directoryAccounts: [{ id: 'a-1', status: 'DEPROVISIONED' }] },
    ],
  ])('has neither for %s', (_who, profile) => {
    expect(open('', profile).tabs).toEqual(NO_DIRECTORY);
    expect(open('&tab=licences', profile).open).toBe('overview');
  });

  it('opens a link to a tab that went: Devices in Accounts and Devices, Details in Overview', () => {
    expect(open('&tab=devices', USER).open).toBe('accounts');
    expect(open('&tab=details', USER).open).toBe('overview');
  });

  it('draws the same tabs, and the one in the URL, while the person is read', () => {
    window.history.replaceState(null, '', '/users/details?id=profile-1&tab=accounts');
    act(() => root.render(<ProfilePage profile={null} />));
    expect(drawn()).toEqual({ tabs: ALL, open: 'accounts' });
  });
});

it('says which tab could not be read under the tabs, and Try Again reads it again', () => {
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
  const user = { ...CONTACT, directoryAccounts: [live('a-1')] };
  failing.add('groups');
  expect(open('&tab=user-groups', user).tabs).toEqual([
    'Overview',
    'Accounts and Devices',
    'Groups',
    'Licences',
    'Tickets',
    'Try Again',
  ]);
  expect(container.textContent).toContain("Couldn't load groups.Try again in a moment.");

  failing.clear();
  act(() => [...container.querySelectorAll('button')].at(-1)?.click());
  expect(drawn().open).toBe('groups of a-1');
  logged.mockRestore();
});

describe("a person's Tickets tab by permission", () => {
  it('is there with View on Tickets', () => {
    expect(openTicketsAs(everythingBut())).toEqual({
      tabs: ['Overview', 'Accounts and Devices', 'Tickets'],
      open: 'tickets',
    });
  });

  it('is left out without it: a link to it opens Overview', () => {
    expect(openTicketsAs(everythingBut('TICKETS_VIEW'))).toEqual({
      tabs: ['Overview', 'Accounts and Devices'],
      open: 'overview',
    });
  });

  it('draws no ticket while only the roles flag is out', () => {
    useFeatureFlagsStore.getState().reset();
    expect(openTicketsAs(everythingBut('TICKETS_VIEW')).open).toBeUndefined();
  });
});
