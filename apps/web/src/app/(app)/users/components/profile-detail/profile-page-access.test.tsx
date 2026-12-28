/**
 * RBAC (CU-17tkuw6b73x): a person's page is the Customers area's; the tickets they raised are read under Tickets, so the
 * tab is there only for a person with View on Tickets.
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
vi.mock('../user-detail/user-detail-header', () => ({ toActionAccount: () => null }));
vi.mock('../user-detail/user-detail-view', () => ({ DetailsTabBody: () => null }));
vi.mock('../user-detail/user-devices-tab', () => ({ UserDevicesTab: () => null }));
vi.mock('../user-detail/user-groups-tab', () => ({ UserGroupsTab: () => null }));
vi.mock('../user-detail/user-licences-tab', () => ({ UserLicencesTab: () => null }));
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

const PROFILE = { id: 'profile-1', directoryAccounts: [] } as unknown as profilePage_profile$key;

function openTicketsAs(me: TestPerson['me']) {
  window.history.replaceState(null, '', '/users/details?id=profile-1&tab=tickets');
  person.me = me;
  act(() => root.render(<ProfilePage profile={PROFILE} />));
  return {
    tabs: [...container.querySelectorAll('button')].map(b => b.textContent?.trim()),
    open: container.querySelector('output')?.textContent,
  };
}

describe("a person's Tickets tab by permission", () => {
  it('is there with View on Tickets', () => {
    expect(openTicketsAs(everythingBut())).toEqual({
      tabs: ['Overview', 'Accounts and devices', 'Tickets'],
      open: 'tickets',
    });
  });

  it('is left out without it: a link to it opens Overview', () => {
    expect(openTicketsAs(everythingBut('TICKETS_VIEW'))).toEqual({
      tabs: ['Overview', 'Accounts and devices'],
      open: 'overview',
    });
  });

  it('draws no ticket while only the roles flag is out', () => {
    useFeatureFlagsStore.getState().reset();
    expect(openTicketsAs(everythingBut('TICKETS_VIEW')).open).toBeUndefined();
  });
});
