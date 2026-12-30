/**
 * What Monitoring's open tab does while access is read (RBAC, CU-17tkuw6b73x). Policies and Queries read Fleet as soon as
 * they are drawn, loading scope or not, so they are drawn only for someone who may read them, or before `/me` answers,
 * when no request goes out yet.
 */
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubLayoutApis } from '@/app/hooks/use-table-layout.fixtures';
import { ADMIN_ROLE_RESTRICTED_TITLE } from '@/lib/access';

type Gate = 'loading' | 'allowed' | 'denied';
const access = vi.hoisted(() => ({
  answered: true,
  gates: {} as Record<string, 'loading' | 'allowed' | 'denied'>,
  fleet: 'allowed' as 'loading' | 'allowed' | 'denied',
  profiles: 'on' as 'on' | 'off',
  customers: 'every' as 'every' | 'limited',
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => access.answered,
  usePermissionGate: (permission: string) => access.gates[permission],
  useAdminRoleGate: () => access.fleet,
}));
vi.mock('@/app/hooks/use-customer-limit', () => ({ useCustomerLimit: () => access.customers }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/monitoring',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('./profiles/use-windows-mdm-profiles-gate', () => ({
  useWindowsMdmProfilesGate: () => access.profiles,
}));
// The tabs are stand-ins (the real ones read Relay and Fleet): which one is open, and whether it sits in a loading scope.
vi.mock('./profiles/profiles-list', () => ({ WindowsProfiles: () => <Tab name="profiles" /> }));
vi.mock('./profiles/profiles-table', () => ({ PROFILES_RESET_PARAMS: [] }));
vi.mock('./components/tabs/policies', () => ({ Policies: () => <Tab name="policies" />, POLICIES_PAGER_PARAMS: [] }));
vi.mock('./components/tabs/queries', () => ({ Queries: () => <Tab name="queries" />, QUERIES_PAGER_PARAMS: [] }));

function Tab({ name }: { name: string }) {
  return <output>{useLoadingScope() ? `${name}, loading` : name}</output>;
}

import Monitoring from './page';

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  stubLayoutApis();
  access.answered = true;
  access.profiles = 'on';
  access.customers = 'every';
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, '', '/');
});

/** Opens Monitoring at `tab` (null: the plain address) with these answers: the tab drawn, or nothing. */
function open(tab: string | null, monitoring: Gate, devices: Gate, fleet: Gate) {
  window.history.replaceState(null, '', tab === null ? '/monitoring' : `/monitoring?tab=${tab}`);
  access.gates = { MONITORING_VIEW: monitoring, DEVICES_VIEW: devices };
  access.fleet = fleet;
  act(() => root.render(null));
  act(() => root.render(<Monitoring />));
  return container.querySelector('output')?.textContent ?? null;
}

describe('the open Monitoring tab while access is read', () => {
  it('is drawn in its loading form until /me answers', () => {
    access.answered = false;
    expect(open('policies', 'loading', 'loading', 'loading')).toBe('policies, loading');
  });

  it('is not drawn for someone /me lists without it while the flag is read: it would read Fleet', () => {
    expect(open('policies', 'loading', 'allowed', 'allowed')).toBeNull();
    expect(open('queries', 'allowed', 'allowed', 'loading')).toBeNull();
    expect(open('profiles', 'allowed', 'loading', 'allowed')).toBeNull();
  });

  it('opens at once for someone who holds what it needs, whatever the other tabs still wait for', () => {
    expect(open('policies', 'allowed', 'loading', 'allowed')).toBe('policies');
    expect(open('profiles', 'loading', 'allowed', 'loading')).toBe('profiles');
  });
});

/** A link to a tab the person may not see (CU-17tkuw6jczt): its access message, never another tab under its name. */
describe('a Monitoring tab the address names and the person may not see', () => {
  const title = () => container.querySelector('h1')?.textContent ?? null;

  it('is the message of Checks without View on Monitoring, though Configuration Profiles are theirs', () => {
    for (const tab of ['policies', 'queries']) {
      expect(open(tab, 'denied', 'allowed', 'denied')).toBeNull();
      expect(title()).toBe('No access to Monitoring');
      expect(container.textContent).toContain('Your role does not include View on Monitoring.');
    }
  });

  it('tells a person limited to some customers that it is their customers, as Checks does', () => {
    access.customers = 'limited';
    expect(open('policies', 'denied', 'allowed', 'denied')).toBeNull();
    expect(title()).toBe('No access to Monitoring');
    expect(container.textContent).toContain('Monitoring covers every customer');
  });

  it('names the role where View on Monitoring is there and the role is not the Owner or an Admin', () => {
    for (const tab of ['policies', 'queries']) {
      expect(open(tab, 'allowed', 'allowed', 'denied')).toBeNull();
      expect(title()).toBe(ADMIN_ROLE_RESTRICTED_TITLE);
    }
  });

  it('names Devices for Configuration Profiles, whether Policies are theirs or not', () => {
    expect(open('profiles', 'allowed', 'denied', 'allowed')).toBeNull();
    expect(title()).toBe('No access to Devices');
    expect(open('profiles', 'denied', 'denied', 'denied')).toBeNull();
    expect(title()).toBe('No access to Devices');
  });

  it('shows neither another tab nor the message before access is known', () => {
    access.answered = false;
    expect(open('queries', 'loading', 'loading', 'loading')).toBe('queries, loading');
    expect(title()).toBeNull();

    access.answered = true;
    expect(open('queries', 'loading', 'allowed', 'loading')).toBeNull();
    expect(title()).toBeNull();
  });
});

describe('an address that names no tab the person is refused', () => {
  it('opens the first tab they have: a plain address, an unknown tab', () => {
    for (const tab of [null, 'policy']) {
      expect(open(tab, 'denied', 'allowed', 'denied')).toBe('profiles');
      expect(open(tab, 'allowed', 'allowed', 'allowed')).toBe('policies');
    }
  });

  it('opens Policies for a link to Configuration Profiles where the tenant does not have them', () => {
    access.profiles = 'off';
    expect(open('profiles', 'allowed', 'denied', 'allowed')).toBe('policies');
  });

  it('is the message with no tab left', () => {
    expect(open(null, 'denied', 'denied', 'denied')).toBeNull();
    expect(container.querySelector('h1')?.textContent).toBe('No access to Monitoring');
  });

  it('opens the tab asked for with every View (the Owner, an Admin, and everybody with roles off)', () => {
    for (const tab of ['policies', 'queries', 'profiles']) {
      expect(open(tab, 'allowed', 'allowed', 'allowed')).toBe(tab);
    }
  });
});
