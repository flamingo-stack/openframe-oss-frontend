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

function Probe({ onRender }: { onRender: (tabs: ReturnType<typeof useMonitoringTabs>) => void }) {
  onRender(useMonitoringTabs());
  return null;
}

function tabsWith(
  gates: typeof access.gates,
  profiles: typeof access.profiles = 'on',
  fleet: typeof access.fleet = 'allowed',
) {
  access.gates = gates;
  access.profiles = profiles;
  access.fleet = fleet;
  act(() =>
    root.render(
      <Probe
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

  it('says it is waiting while either answer is pending', () => {
    expect(tabsWith({ MONITORING_VIEW: 'loading', DEVICES_VIEW: 'allowed' })?.loadingAccess).toBe(true);
    expect(tabsWith({ MONITORING_VIEW: 'allowed', DEVICES_VIEW: 'allowed' })?.loadingAccess).toBe(false);
  });

  it('waits while the role is pending', () => {
    expect(tabsWith({ MONITORING_VIEW: 'allowed' }, 'on', 'loading')?.loadingAccess).toBe(true);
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
