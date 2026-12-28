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

type Gate = 'loading' | 'allowed' | 'denied';
const access = vi.hoisted(() => ({
  answered: true,
  gates: {} as Record<string, 'loading' | 'allowed' | 'denied'>,
  fleet: 'allowed' as 'loading' | 'allowed' | 'denied',
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useAccessAnswered: () => access.answered,
  usePermissionGate: (permission: string) => access.gates[permission],
  useAdminRoleGate: () => access.fleet,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined }),
  usePathname: () => '/monitoring',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('./profiles/use-windows-mdm-profiles-gate', () => ({ useWindowsMdmProfilesGate: () => 'on' }));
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
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.replaceState(null, '', '/');
});

/** Opens Monitoring at `tab` with these answers: the tab drawn, or nothing. */
function open(tab: string, monitoring: Gate, devices: Gate, fleet: Gate) {
  window.history.replaceState(null, '', `/monitoring?tab=${tab}`);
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

  it('gives way to the first tab the person may open once refused', () => {
    expect(open('policies', 'allowed', 'allowed', 'denied')).toBe('profiles');
    expect(container.textContent).not.toContain('Owner and Admins only');
  });
});
