/**
 * RBAC (CU-17tkuw6b73x): the gate of a module that other pages show a tab or a section of (Incidents, Remote Sessions,
 * the audit log, the directory, "Needs you") also asks for the View the backend checks on its reads. Without it the
 * module is off for that person, as where the tenant does not have it; while it is read, loading. Over the real
 * permission gates, with every feature flag on.
 */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDirectoryGate, useDirectoryGateAnswer } from '@/app/(app)/devices/hooks/use-directory-gate';
import { useSessionRecordingsGate } from '@/app/(app)/devices/hooks/use-session-recordings-gate';
import { useIncidentGroupsGate, useIncidentsGate } from '@/app/(app)/incidents/hooks/use-incidents-gate';
import { useNeedsYouGates } from '@/app/(app)/mingo/home/needs-you/use-needs-you-gates';
import type { Permission } from '@/lib/access';
import type { FeatureFlagGate } from '@/lib/feature-flags';
import { everythingBut, type TestPerson } from './permission-gate.fixtures';
import { useAuditLogGate } from './use-audit-log-gate';

// The real permission gates (RBAC, CU-17tkuw6b73x) over a person whose `/me` the test sets.
const person = vi.hoisted((): TestPerson => ({ me: null }));
vi.mock('@/app/(auth)/auth/hooks/use-auth-session', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).sessionOf(person),
);
const env = vi.hoisted(() => ({ flag: 'on' as 'on' | 'off' | 'loading', connectionsRead: false }));
vi.mock('./use-feature-flag', () => ({ useFeatureFlagGate: () => env.flag }));
vi.mock('@/app/(app)/cloud-tenant-management/components/shared/use-tenant-management-gate', () => ({
  useTenantManagementV2Gate: () => env.flag,
}));
vi.mock('./use-non-suspending-query', () => ({
  useNonSuspendingQuery: (_query: unknown, _variables: unknown, enabled: boolean) => {
    env.connectionsRead = enabled;
    return { data: { directoryConnections: { totalCount: 1 } }, isLoading: false };
  },
}));
vi.mock('react-relay', () => ({ graphql: () => ({}) }));

const useNeedsYouIncidents = () => useNeedsYouGates().incidents;
const useNeedsYouTickets = () => useNeedsYouGates().tickets;

const GATES: { name: string; view: Permission; hook: () => FeatureFlagGate }[] = [
  { name: 'the audit log', view: 'AUDIT_LOG_VIEW', hook: useAuditLogGate },
  { name: 'incidents', view: 'INCIDENTS_VIEW', hook: useIncidentsGate },
  { name: 'incident groups', view: 'INCIDENTS_VIEW', hook: useIncidentGroupsGate },
  { name: 'remote sessions', view: 'REMOTE_SESSIONS_VIEW', hook: useSessionRecordingsGate },
  { name: 'the directory', view: 'CLOUD_TENANTS_VIEW', hook: useDirectoryGate },
  { name: 'needs you: incidents', view: 'INCIDENTS_VIEW', hook: useNeedsYouIncidents },
  { name: 'needs you: tickets', view: 'TICKETS_VIEW', hook: useNeedsYouTickets },
];

let root: Root;

function read<T>(hook: () => T): T {
  let value: T | undefined;
  function Probe() {
    value = hook();
    return null;
  }
  act(() => root.render(<Probe />));
  return value as T;
}

beforeEach(() => {
  window.__ENV = { NODE_ENV: 'test', NEXT_PUBLIC_APP_MODE: 'saas-tenant' };
  env.flag = 'on';
  person.me = everythingBut();
  root = createRoot(document.createElement('div'));
});

afterEach(() => {
  act(() => root.unmount());
  window.__ENV = { NODE_ENV: 'test' };
});

describe.each(GATES)('the gate of $name', ({ view, hook }) => {
  it(`is on with ${view}, and off without it alone`, () => {
    expect(read(hook)).toBe('on');
    person.me = everythingBut(view);
    expect(read(hook)).toBe('off');
  });

  it('is loading, not off, while /me is read', () => {
    person.me = null;
    expect(read(hook)).toBe('loading');
  });
});

describe('what the gates leave alone', () => {
  it("asks for no View but the module's own", () => {
    const answers = (view: Permission) => {
      person.me = everythingBut(view);
      return GATES.filter(gate => read(gate.hook) === 'off').map(gate => gate.view);
    };
    for (const view of new Set(GATES.map(gate => gate.view))) {
      expect(new Set(answers(view))).toEqual(new Set([view]));
    }
    expect(answers('DEVICES_VIEW')).toEqual([]);
  });

  it('counts no directory connections for a person who may not read them, and never keeps that answer', () => {
    person.me = everythingBut('CLOUD_TENANTS_VIEW');
    expect(read(useDirectoryGateAnswer)).toEqual({ gate: 'off', counted: false });
    expect(env.connectionsRead).toBe(false);
  });

  it('asks for approvals in "Needs you" only for a person with View on Mingo, whose answers they are', () => {
    person.me = { permissions: [] };
    expect(read(useNeedsYouGates)).toEqual({ approvals: 'off', incidents: 'off', tickets: 'off' });
    person.me = { permissions: ['MINGO_VIEW'] };
    expect(read(useNeedsYouGates)).toEqual({ approvals: 'on', incidents: 'off', tickets: 'off' });
  });
});
