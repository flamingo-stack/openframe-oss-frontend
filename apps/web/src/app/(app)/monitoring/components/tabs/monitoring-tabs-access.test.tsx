/**
 * RBAC (CU-17tkuw6b73x): Policies and Queries need View on Monitoring, Configuration Profiles View on Devices (and its
 * flag), the permissions the backend checks on each tab's reads. With none left the page is an access message.
 * Policies and Queries read Fleet, which only the Owner and Admins reach (the gateway's `/tools/**`), whatever the
 * role allows.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMonitoringTabs } from './monitoring-tabs';

const access = vi.hoisted(() => ({
  gates: {} as Record<string, 'loading' | 'allowed' | 'denied'>,
  profiles: 'on' as 'loading' | 'on' | 'off',
  fleet: 'allowed' as 'loading' | 'allowed' | 'denied',
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionGate: (permission: string) => access.gates[permission] ?? 'denied',
  useAdminRoleGate: () => access.fleet,
}));
vi.mock('../../profiles/use-windows-mdm-profiles-gate', () => ({ useWindowsMdmProfilesGate: () => access.profiles }));
vi.mock('next/navigation', () => ({ usePathname: () => '/monitoring', useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('./policies', () => ({ Policies: () => null }));
vi.mock('./queries', () => ({ Queries: () => null }));
vi.mock('../../profiles/profiles-list', () => ({ WindowsProfiles: () => null }));

let root: Root;
let seen: ReturnType<typeof useMonitoringTabs> | undefined;

function Probe({
  requested,
  onRender,
}: {
  requested?: string;
  onRender: (tabs: ReturnType<typeof useMonitoringTabs>) => void;
}) {
  onRender(useMonitoringTabs(requested));
  return null;
}

function tabsWith(
  gates: typeof access.gates,
  profiles: typeof access.profiles = 'on',
  fleet: typeof access.fleet = 'allowed',
  requested?: string,
) {
  access.gates = gates;
  access.profiles = profiles;
  access.fleet = fleet;
  act(() =>
    root.render(
      <Probe
        requested={requested}
        onRender={tabs => {
          seen = tabs;
        }}
      />,
    ),
  );
  return seen;
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  seen = undefined;
  root = createRoot(document.createElement('div'));
});

afterEach(() => act(() => root.unmount()));

const ids = (tabs?: ReturnType<typeof useMonitoringTabs>) => tabs?.tabs.map(tab => tab.id);

describe('useMonitoringTabs by permission', () => {
  it('shows every tab with both Views (and every tab with roles off, where both answer allowed)', () => {
    expect(ids(tabsWith({ MONITORING_VIEW: 'allowed', DEVICES_VIEW: 'allowed' }))).toEqual([
      'policies',
      'queries',
      'profiles',
    ]);
  });

  it('keeps Policies and Queries for Monitoring View alone', () => {
    expect(ids(tabsWith({ MONITORING_VIEW: 'allowed' }))).toEqual(['policies', 'queries']);
  });

  it('keeps Configuration Profiles for Devices View alone, behind its flag', () => {
    expect(ids(tabsWith({ DEVICES_VIEW: 'allowed' }))).toEqual(['profiles']);
    expect(ids(tabsWith({ DEVICES_VIEW: 'allowed' }, 'off'))).toEqual([]);
  });

  it('leaves no tab without either View', () => {
    expect(ids(tabsWith({}))).toEqual([]);
  });

  it('has each tab wait for its own permission only', () => {
    const pendingMonitoring = tabsWith({ MONITORING_VIEW: 'loading', DEVICES_VIEW: 'allowed' });
    expect(pendingMonitoring?.accessTo('policies')).toBe('loading');
    expect(pendingMonitoring?.accessTo('queries')).toBe('loading');
    expect(pendingMonitoring?.accessTo('profiles')).toBe('allowed');

    const pendingDevices = tabsWith({ MONITORING_VIEW: 'allowed', DEVICES_VIEW: 'loading' });
    expect(pendingDevices?.accessTo('policies')).toBe('allowed');
    expect(pendingDevices?.accessTo('profiles')).toBe('loading');
  });

  it('has Policies and Queries wait for the role too, and a refusal of either wins over the wait', () => {
    expect(tabsWith({ MONITORING_VIEW: 'allowed' }, 'on', 'loading')?.accessTo('policies')).toBe('loading');
    expect(tabsWith({ MONITORING_VIEW: 'loading' }, 'on', 'denied')?.accessTo('policies')).toBe('denied');
    expect(tabsWith({ MONITORING_VIEW: 'denied' }, 'on', 'loading')?.accessTo('policies')).toBe('denied');
  });

  it('keeps the tabs while the answers are pending, so the strip never fills in late', () => {
    const pending = tabsWith({ MONITORING_VIEW: 'loading', DEVICES_VIEW: 'loading' }, 'on', 'loading');
    expect(ids(pending)).toEqual(['policies', 'queries', 'profiles']);
  });
});

/** The profiles are not on in every environment: their tab is drawn before its flag answers only where it is needed. */
describe('useMonitoringTabs while the profiles flag is read', () => {
  const both = { MONITORING_VIEW: 'allowed', DEVICES_VIEW: 'allowed' } as const;

  it('leaves Configuration Profiles out, unless the link asks for them', () => {
    expect(ids(tabsWith(both, 'loading'))).toEqual(['policies', 'queries']);
    expect(ids(tabsWith(both, 'loading', 'allowed', 'policies'))).toEqual(['policies', 'queries']);
    expect(ids(tabsWith(both, 'loading', 'allowed', 'profiles'))).toEqual(['policies', 'queries', 'profiles']);
  });

  it('keeps them where no other tab is left, so nobody reads an access message that then goes', () => {
    expect(ids(tabsWith({ DEVICES_VIEW: 'allowed' }, 'loading'))).toEqual(['profiles']);
    expect(ids(tabsWith(both, 'loading', 'denied'))).toEqual(['profiles']);
  });

  it('never keeps them for someone without View on Devices', () => {
    expect(ids(tabsWith({ MONITORING_VIEW: 'allowed' }, 'loading', 'allowed', 'profiles'))).toEqual([
      'policies',
      'queries',
    ]);
  });
});

describe('useMonitoringTabs by role', () => {
  it('drops Policies and Queries for a role outside the Owner and Admins, and keeps Configuration Profiles', () => {
    const tabs = tabsWith({ MONITORING_VIEW: 'allowed', DEVICES_VIEW: 'allowed' }, 'on', 'denied');

    expect(ids(tabs)).toEqual(['profiles']);
    expect(tabs?.fleetDenied).toBe(true);
  });

  it('says the role is what keeps Monitoring View out, so the page can name it', () => {
    const tabs = tabsWith({ MONITORING_VIEW: 'allowed' }, 'on', 'denied');

    expect(ids(tabs)).toEqual([]);
    expect(tabs?.fleetDenied).toBe(true);
  });

  it('does not blame the role when Monitoring View is missing too', () => {
    expect(tabsWith({}, 'on', 'denied')?.fleetDenied).toBe(false);
    expect(tabsWith({ MONITORING_VIEW: 'allowed' })?.fleetDenied).toBe(false);
  });
});

describe('useMonitoringTabs for a tab the address names', () => {
  const refused = (requested: string | undefined, gates: typeof access.gates, profiles?: typeof access.profiles) =>
    tabsWith(gates, profiles, 'allowed', requested)?.refused;

  it('says which one the person may not see', () => {
    expect(refused('policies', { DEVICES_VIEW: 'allowed' })).toBe('policies');
    expect(refused('queries', { DEVICES_VIEW: 'allowed' })).toBe('queries');
    expect(refused('profiles', { MONITORING_VIEW: 'allowed' })).toBe('profiles');
    expect(tabsWith({ MONITORING_VIEW: 'allowed' }, 'on', 'denied', 'queries')?.refused).toBe('queries');
  });

  it('refuses nothing for no tab, an unknown one, one the tenant does not have, or one they may see', () => {
    expect(refused(undefined, { DEVICES_VIEW: 'allowed' })).toBeNull();
    expect(refused('', { DEVICES_VIEW: 'allowed' })).toBeNull();
    expect(refused('policy', { DEVICES_VIEW: 'allowed' })).toBeNull();
    expect(refused('profiles', { MONITORING_VIEW: 'allowed' }, 'off')).toBeNull();
    expect(refused('policies', { MONITORING_VIEW: 'allowed' })).toBeNull();
  });

  it('refuses nothing while the answer is read', () => {
    expect(refused('policies', { MONITORING_VIEW: 'loading' })).toBeNull();
    expect(refused('profiles', { DEVICES_VIEW: 'loading' })).toBeNull();
  });
});
